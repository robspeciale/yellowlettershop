import { NextRequest, NextResponse } from 'next/server'
import { matchesCheckoutPin } from '@/lib/payments/checkout-pin'
import { z } from 'zod'
import { paymentCustomerMatches } from '@/lib/payments/payment-customer'
import { privateOrderRequest } from '@/lib/orders/private-request'
import { createClient } from '@/utils/supabase/service'
import { loadPricingConfig } from '@/lib/orders/pricing-config'
import { providerMode } from '@/lib/payments/order-payment'
import { checkoutPaymentError, loadTrustedCheckout } from '@/lib/orders/trusted-checkout'
import { stripeCheckoutMetadata } from '@/lib/payments/intent-metadata'
import { CustomerService } from '@/lib/payments/customer-service'
import { checkoutAttempt, recordIntent, reviewPayment } from '@/lib/payments/checkout-attempt'
import Stripe from 'stripe'

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
  apiVersion: '2025-08-27.basil'
})

const PaymentIntentSchema = z.object({
  orderState: z.record(z.unknown()),
  // Accepted for backwards compatibility with the wizard, then ignored.
  amount: z.number().optional()
})

export const POST = privateOrderRequest(async (req: NextRequest, { userId }) => {
  try {
    const body = await req.json()
    const { orderState } = PaymentIntentSchema.parse(body)

    const supabase = createClient()
    const priced = await loadTrustedCheckout(
      supabase,
      userId,
      orderState,
      await loadPricingConfig(supabase)
    )
    if (!priced.ok) {
      return NextResponse.json({ error: priced.error }, { status: priced.status })
    }

    const attempt = await checkoutAttempt(supabase, userId, orderState, priced, undefined, req.signal)
    if (!attempt) return NextResponse.json({ error: reviewPayment }, { status: 409 })
    const hold = () => NextResponse.json({ error: reviewPayment }, { status: 409 })
    req.signal.throwIfAborted()
    let paymentIntent: Stripe.PaymentIntent
    if (attempt.intent_id) {
      // A prior reply may have been withheld after recording the ID. Never
      // return it as a verified payment until the original receipt matches.
      if (!/^pi_[a-zA-Z0-9]+$/.test(attempt.intent_id)) return hold()
      try {
        paymentIntent = await stripe.paymentIntents.retrieve(attempt.intent_id)
      } catch {
        return hold()
      }
      if (paymentIntent.id !== attempt.intent_id) return hold()
    } else {
      const customerId = await new CustomerService().ensureCustomer(userId, undefined, req.signal)
      // Customer setup can outlast a review or a concurrent draft edit.
      const current = await loadTrustedCheckout(supabase, userId, orderState, await loadPricingConfig(supabase))
      if (!current.ok || current.quoteRevision !== priced.quoteRevision ||
          !await paymentCustomerMatches(supabase, userId, customerId) ||
          !matchesCheckoutPin(attempt, attempt.draft_id, current)) {
        return NextResponse.json({ error: 'Review the current proof and price before payment.' }, { status: 409 })
      }
      req.signal.throwIfAborted()
      paymentIntent = await stripe.paymentIntents.create({
        amount: priced.amountCents,
        currency: 'usd',
        customer: customerId,
        capture_method: 'manual',
        payment_method_types: ['card'],
        metadata: { ...stripeCheckoutMetadata(userId, priced.pricingInputs), attempt_id: attempt.id },
        description: `Direct Mail Order - ${priced.mailingOptions.serviceLevel.replace('_', ' ')} service`
      }, {
        idempotencyKey: 'checkout:' + attempt.id,
      })
      await recordIntent(supabase, attempt, paymentIntent.id)
      if (paymentIntent.customer !== customerId) return hold()
    }
    req.signal.throwIfAborted()
    if (!providerMode(paymentIntent.livemode) || paymentIntent.metadata?.attempt_id !== attempt.id ||
        checkoutPaymentError(paymentIntent, priced, userId) ||
        !['requires_payment_method', 'requires_confirmation', 'requires_action', 'requires_capture'].includes(paymentIntent.status)) {
      return hold()
    }
    const latest = await loadTrustedCheckout(supabase, userId, orderState, await loadPricingConfig(supabase))
    if (!latest.ok || latest.quoteRevision !== priced.quoteRevision) return hold()
    const receipt = await checkoutAttempt(supabase, userId, orderState, latest, paymentIntent.id, req.signal)
    if (!receipt || receipt.id !== attempt.id || (receipt.capture_before && paymentIntent.status !== 'requires_capture') ||
        !await paymentCustomerMatches(supabase, userId, paymentIntent.customer) ||
        !matchesCheckoutPin(receipt, receipt.draft_id, latest)) return hold()

    return NextResponse.json({
      paymentIntentId: paymentIntent.id,
      amount: latest.total,
      pricing: latest.pricing,
    })
  } catch (error) {

    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid request data', details: error.errors },
        { status: 400 }
      )
    }

    if (error instanceof Stripe.errors.StripeError) {
      return NextResponse.json(
        { error: 'Payment intent creation failed' },
        { status: 400 }
      )
    }

    return NextResponse.json(
      { error: 'Payment intent creation failed' },
      { status: 500 }
    )
  }
})
