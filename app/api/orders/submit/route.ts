import { NextRequest, NextResponse } from 'next/server'
import { matchesCheckoutPin, receiptFields } from '@/lib/payments/checkout-pin'
import { z } from 'zod'
import type { AuthenticatedRequest } from '@/lib/auth/middleware'
import { paymentCustomerMatches } from '@/lib/payments/payment-customer'
import { privateOrderRequest } from '@/lib/orders/private-request'
import { createClient } from '@/utils/supabase/service'
import { generateProofForOrder } from '@/lib/orders/generate-proof'
import { buildOrderInsert } from '@/lib/orders/order-insert'
import { loadPricingConfig } from '@/lib/orders/pricing-config'
import { checkoutPaymentError, loadTrustedCheckout } from '@/lib/orders/trusted-checkout'
import { notifyOrder, stageNotice } from '@/lib/orders/order-notice'
import { checkoutAttempt, recordHold, reviewPayment } from '@/lib/payments/checkout-attempt'
import { attachCheckout, checkoutAssociation, closeOriginalDraft } from '@/lib/payments/checkout-link'
import { PaymentConflict, providerMode } from '@/lib/payments/order-payment'
import Stripe from 'stripe'

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, { apiVersion: '2025-08-27.basil' })

const SubmitOrderSchema = z.object({
  orderState: z.record(z.unknown())
})

export const POST = privateOrderRequest(async (req: NextRequest, { userId }: AuthenticatedRequest) => {
  try {
    const body = await req.json()
    const { orderState } = SubmitOrderSchema.parse(body)

    const payment = (orderState as Record<string, unknown>).payment as
      | { paymentIntentId?: string; paymentMethodId?: unknown }
      | undefined

    const paymentIntentId = payment?.paymentIntentId
    if (!paymentIntentId || typeof paymentIntentId !== 'string' || !/^pi_[a-zA-Z0-9]+$/.test(paymentIntentId)) {
      return NextResponse.json(
        { error: 'Payment must be authorized before submitting' },
        { status: 400 }
      )
    }

    const supabase = createClient()
    const draft = z.string().uuid().safeParse(orderState.orderId)
    if (!draft.success) return NextResponse.json({ error: reviewPayment }, { status: 409 })
    const existing = await supabase.from('orders').select('*')
      .eq('stripe_payment_intent_id', paymentIntentId).eq('created_by', userId).maybeSingle()
    if (existing.error) throw existing.error
    if (existing.data) {
      const { id, status } = existing.data
      await checkoutAssociation(supabase, userId, existing.data, 'submit', draft.data)
      // A replay recovers the original order ID. Its fulfillment history is
      // checked on the owner page against the current printer records.
      const known = ['submitted', 'failed', 'cancelled'].includes(status)
      return NextResponse.json({ orderId: id, status: known ? status : 'review' })
    }
    const priced = await loadTrustedCheckout(
      supabase,
      userId,
      orderState as Record<string, unknown>,
      await loadPricingConfig(supabase)
    )
    if (!priced.ok) {
      return NextResponse.json({ error: priced.error }, { status: priced.status })
    }
    const attempt = await checkoutAttempt(supabase, userId, orderState, priced, paymentIntentId)
    if (!attempt) return NextResponse.json({ error: reviewPayment }, { status: 409 })
    const serverTotal = priced.total
    let pi: Stripe.PaymentIntent
    try {
      pi = await stripe.paymentIntents.retrieve(paymentIntentId, { expand: ['latest_charge'] })
    } catch {
      return NextResponse.json({ error: 'Check the existing authorization before trying again.' }, { status: 402 })
    }
    if (!providerMode(pi.livemode) || pi.id !== paymentIntentId || pi.metadata.attempt_id !== attempt.id) {
      return NextResponse.json({ error: reviewPayment }, { status: 409 })
    }
    if (pi.status !== 'requires_capture') {
      return NextResponse.json({ error: `Payment is not authorized (status: ${pi.status}).` }, { status: 402 })
    }
    if (pi.metadata?.user_id !== userId) {
      return NextResponse.json({ error: 'Payment does not belong to this account.' }, { status: 403 })
    }
    const mismatch = checkoutPaymentError(pi, priced, userId)
    if (mismatch) return NextResponse.json({ error: mismatch.error }, { status: mismatch.status })

    if (pi.amount_capturable !== priced.amountCents) {
      return NextResponse.json({ error: 'The full amount is no longer authorized.' }, { status: 402 })
    }
    if (!await paymentCustomerMatches(supabase, userId, pi.customer)) {
      return NextResponse.json({ error: 'Payment account mismatch.' }, { status: 403 })
    }
    const before = await recordHold(supabase, attempt, pi)
    if (!before || !pi.latest_charge || typeof pi.latest_charge === 'string') {
      return NextResponse.json({ error: 'Check the existing authorization before retrying.' }, { status: 409 })
    }
    // Keep any recovered hold. Only the selected card can support a new order.
    // An existing order above remains recoverable with its original reference.
    const selected = z.string().max(120).regex(/^pm_[a-zA-Z0-9]+$/).safeParse(payment?.paymentMethodId)
    if (!selected.success || selected.data !== pi.payment_method) {
      return NextResponse.json({ error: reviewPayment }, { status: 409 })
    }
    // Preserve evidence of an existing hold even if approval expired during the read.
    // A new order still needs the current review. Never retry the authorization here.
    const current = await loadTrustedCheckout(supabase, userId, orderState, await loadPricingConfig(supabase))
    if (!current.ok || !('review' in current) || current.quoteRevision !== priced.quoteRevision ||
        !matchesCheckoutPin(attempt, attempt.draft_id, current)) {
      return NextResponse.json({ error: reviewPayment }, { status: 409 })
    }
    const now = new Date().toISOString()
    const insert = buildOrderInsert(
      {
        ...priced.snapshot,
        approval: {
          designLocked: true, termsAccepted: true, approvedAt: current.review.approvedAt, approvedBy: userId,
          quoteRevision: priced.quoteRevision,
        },
        payment: {
          paymentIntentId, livemode: pi.livemode, amount: pi.amount / 100, currency: pi.currency,
          status: 'authorized', quoteRevision: priced.quoteRevision,
        },
      },
      userId,
      { paymentIntentId, amountAuthorized: pi.amount / 100 },
      now
    )
    insert.metadata = {
      ...insert.metadata,
      checkout_review: current.review,
      checkout_draft_id: attempt.draft_id,
      attempt_id: attempt.id, capture_before: before, charge_id: pi.latest_charge.id,
      pricing_inputs: priced.pricingInputs,
      validation_job_id: priced.jobId,
    }

    // Compare the JSON saved by the database, including omitted optional fields.
    const confirmation = stageNotice(JSON.parse(JSON.stringify(insert.metadata)), 'confirmation')
    if (!confirmation) return NextResponse.json({ error: reviewPayment }, { status: 409 })
    insert.metadata = confirmation.metadata
    if (!await paymentCustomerMatches(supabase, userId, pi.customer) ||
        !matchesCheckoutPin(attempt, attempt.draft_id, current) || Date.parse(before) <= Date.now()) {
      return NextResponse.json({ error: reviewPayment }, { status: 409 })
    }
    // Stop before a new order. If insertion already succeeded, preserve the
    // original association. An interrupted page can recover that order later.
    req.signal.throwIfAborted()
    const { data: order, error: orderError } = await supabase
      .from('orders')
      .insert(insert)
      .select('id')
      .single()

    if (orderError) {
      if (orderError.code === '23505') {
        return NextResponse.json({ error: 'This payment has already been used' }, { status: 409 })
      }
      throw orderError
    }

    await attachCheckout(supabase, order.id, {
      ...receiptFields(attempt), id:attempt.id, draft_id:attempt.draft_id, owner_id:userId,
      intent_id:paymentIntentId, charge_id:pi.latest_charge.id, capture_before:before,
      quote_revision:priced.quoteRevision, amount_cents:priced.amountCents,
    })
    await closeOriginalDraft(supabase, userId, attempt.draft_id, current.review.draftRevision, order.id)
    if (req.signal.aborted) return NextResponse.json({ error: reviewPayment }, { status: 409 })
    await notifyOrder(supabase, confirmation, {
      id: order.id, owner: userId, intent: paymentIntentId, amount: serverTotal, count: priced.recordCount,
    })

    // The order already exists. Only a separate proof retry may publish
    // if the file service or the post-insert status read was interrupted.
    if (req.signal.aborted) return NextResponse.json({ error: reviewPayment }, { status: 409 })
    let proofUrl: string | null = null
    try {
      const proof = await generateProofForOrder(order.id, userId)
      if (proof.ok && proof.proofUrl) proofUrl = proof.proofUrl
      else console.error('Proof publication needs review')
    } catch {
      console.error('Proof publication could not be confirmed')
    }

    return NextResponse.json({
      orderId: order.id,
      status: 'submitted',
      proofUrl,
    })
  } catch (err) {
    if (err instanceof PaymentConflict) return NextResponse.json({ error: reviewPayment }, { status: 409 })
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid request', details: err.errors }, { status: 400 })
    }
    console.error('Order submission failed')
    return NextResponse.json({ error: 'Failed to submit order' }, { status: 500 })
  }
})
