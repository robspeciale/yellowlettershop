import { NextRequest, NextResponse } from 'next/server'
import { matchesCheckoutPin } from '@/lib/payments/checkout-pin'
import { z } from 'zod'
import { paymentCustomerMatches } from '@/lib/payments/payment-customer'
import { privateOrderRequest } from '@/lib/orders/private-request'
import { providerMode } from '@/lib/payments/order-payment'
import { checkoutAttempt, recordHold, reviewPayment } from '@/lib/payments/checkout-attempt'
import Stripe from 'stripe'
import { createClient } from '@/utils/supabase/service'
import { loadPricingConfig } from '@/lib/orders/pricing-config'
import { loadTrustedCheckout, checkoutPaymentError } from '@/lib/orders/trusted-checkout'

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, { apiVersion: '2025-08-27.basil' })

const AuthorizePaymentSchema = z.object({
  paymentIntentId: z.string().regex(/^pi_[a-zA-Z0-9]+$/),
  paymentMethodId: z.string().regex(/^pm_[a-zA-Z0-9]+$/).max(120),
  orderState: z.record(z.unknown()),
})

/**
 * Authorize (not capture) a PaymentIntent for the order wizard. Inline-payment
 * model: the PI's authoritative state lives in Stripe; we verify it belongs to
 * this user, attach the chosen card, and confirm with manual capture so it
 * lands in `requires_capture`. The order row is created later by
 * /api/orders/submit. Record the deadline on the attempt before reporting success.
 */
export const POST = privateOrderRequest(async (req: NextRequest, { userId }) => {
  try {
    const { paymentIntentId, paymentMethodId, orderState } = AuthorizePaymentSchema.parse(await req.json())

    const db = createClient()
    const quote = await loadTrustedCheckout(db, userId, orderState, await loadPricingConfig(db))
    if (!quote.ok) return NextResponse.json({ error: quote.error }, { status: quote.status })
    const attempt = await checkoutAttempt(db, userId, orderState, quote, paymentIntentId)
    if (!attempt) return NextResponse.json({ error: reviewPayment }, { status: 409 })
    let intent: Stripe.PaymentIntent
    try {
      intent = await stripe.paymentIntents.retrieve(paymentIntentId, { expand: ['latest_charge'] })
    } catch {
      return NextResponse.json({ error: 'Payment intent not found' }, { status: 404 })
    }
    // Fail closed: a PI without our user_id metadata is not one we issued for
    // this account — reject rather than attach a card to an unverifiable PI.
    if (intent.metadata?.user_id !== userId || intent.metadata.attempt_id !== attempt.id ||
        intent.id !== paymentIntentId || !providerMode(intent.livemode)) {
      return NextResponse.json({ error: 'Payment does not belong to this account' }, { status: 403 })
    }

    const mismatch = checkoutPaymentError(intent, quote, userId)
    if (mismatch) return NextResponse.json({ error: mismatch.error }, { status: mismatch.status })

    const { data: profile, error } = await db.from('user_profiles').select('stripe_customer_id')
      .eq('user_id', userId).single()
    if (error || !profile?.stripe_customer_id || intent.customer !== profile.stripe_customer_id) {
      return NextResponse.json({ error: 'Check your saved card.' }, { status: 403 })
    }
    const review = () => NextResponse.json({ error: 'Check the existing authorization before retrying.' }, { status: 409 })
    const authorization = async (current: Stripe.PaymentIntent) => {
      if (current.id !== paymentIntentId || current.payment_method !== paymentMethodId ||
          current.customer !== profile.stripe_customer_id || !providerMode(current.livemode) ||
          current.metadata?.attempt_id !== attempt.id || checkoutPaymentError(current, quote, userId)) return review()
      if (current.status === 'requires_action' && current.client_secret) {
        if (!await paymentCustomerMatches(db, userId, current.customer)) return review()
        return NextResponse.json({
          status: 'requires_action', clientSecret: current.client_secret, nextAction: current.next_action,
        })
      }
      if (!await recordHold(db, attempt, current) ||
          !await paymentCustomerMatches(db, userId, current.customer)) return review()
      return NextResponse.json({ status: 'succeeded', paymentIntentId })
    }
    if (intent.status === 'requires_capture') return await authorization(intent)
    if (attempt.capture_before) return review()
    if (intent.status === 'requires_action') return await authorization(intent)
    if (!['requires_payment_method', 'requires_confirmation'].includes(intent.status)) {
      return NextResponse.json({ error: 'This payment is no longer available.' }, { status: 409 })
    }
    req.signal.throwIfAborted()
    const method = await stripe.paymentMethods.retrieve(paymentMethodId)
    if (method.id !== paymentMethodId || method.type !== 'card' || !method.card ||
        method.customer !== intent.customer || !providerMode(method.livemode)) {
      return NextResponse.json({ error: 'Choose a card saved to your account.' }, { status: 403 })
    }
    const current = await loadTrustedCheckout(db, userId, orderState, await loadPricingConfig(db))
    if (!current.ok || current.quoteRevision !== quote.quoteRevision ||
        !matchesCheckoutPin(attempt, attempt.draft_id, current)) {
      return NextResponse.json({ error: 'Review the current recipients, design and price.' }, { status: 409 })
    }
    // A profile change during the card or quote read invalidates this request.
    if (!await paymentCustomerMatches(db, userId, intent.customer) ||
        !matchesCheckoutPin(attempt, attempt.draft_id, current)) return review()
    req.signal.throwIfAborted()
    const confirmed = await stripe.paymentIntents.confirm(paymentIntentId, {
      payment_method: paymentMethodId,
      use_stripe_sdk: true,
      expand: ['latest_charge'],
    }, { idempotencyKey: 'authorize:' + attempt.id + ':' + paymentMethodId })

    if (confirmed.status === 'requires_action' || confirmed.status === 'requires_capture') {
      return await authorization(confirmed)
    }

    return NextResponse.json(
      { error: `Payment could not be authorized (status: ${confirmed.status})` },
      { status: 400 }
    )
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid request data', details: error.errors }, { status: 400 })
    }
    if (error instanceof Stripe.errors.StripeError) {
      return NextResponse.json({ error: 'Payment authorization failed' }, { status: 400 })
    }
    return NextResponse.json({ error: 'Payment authorization failed' }, { status: 500 })
  }
})
