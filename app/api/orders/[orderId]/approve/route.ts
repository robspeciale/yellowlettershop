import { NextRequest, NextResponse } from 'next/server'
import { consistentProofDecision } from '@/lib/orders/proof-review'
import { z } from 'zod'
import { withAuth } from '@/lib/auth/middleware'
import { createClient } from '@/utils/supabase/service'
import { canStageNotice, notifyOrder, stageNotice } from '@/lib/orders/order-notice'
import { confirmedCapture, PaymentConflict, reserveDecision, verifiedIntent } from '@/lib/payments/order-payment'
import { recordedCents, verifiedRefundHistory } from '@/lib/payments/refund-history'
import { recheckProduction } from '@/lib/orders/recheck-production'
import { beforeProofDeadline } from '@/lib/payments/proof-deadline'
import Stripe from 'stripe'

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, { apiVersion: '2025-08-27.basil' })

const ApprovalSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('approve'), proofRevision: z.string().regex(/^[a-f0-9]{64}$/) }).strict(),
  z.object({ action: z.literal('reject') }).strict(),
  z.object({ action: z.literal('reconcile'), proofRevision: z.string().regex(/^[a-f0-9]{64}$/) }).strict(),
])

/**
 * Customer verdict on the proof (normalized/inline-payment model).
 * Approve → record proof_approved_at, capture the authorized PaymentIntent,
 * move to 'processing'. Reject → cancel the authorization (releases the hold,
 * no refund processed) and mark the order failed. Capture/cancel failures are
 * surfaced, never absorbed.
 */
export const POST = withAuth(async (req: NextRequest, { userId }) => {
  try {
    const viewer=req.headers?.get('X-YLS-Viewer')
    if (viewer!=null && viewer!==userId) {
      return NextResponse.json({error:'Account changed. Sign in again.'},{status:409,headers:{'Cache-Control':'private, no-store'}})
    }
    const orderId = req.nextUrl.pathname.split('/').slice(-2)[0]
    const decision = ApprovalSchema.parse(await req.json())
    const { action } = decision

    const supabase = createClient()
    const { data: order, error } = await supabase
      .from('orders')
      .select('*')
      .eq('id', orderId)
      .eq('created_by', userId)
      .single()

    if (error || !order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 })
    }
    const conflict = (message: string) => NextResponse.json({ error: message }, { status: 409 })
    const intentId = order.stripe_payment_intent_id
    const cents = recordedCents(order.total_cost)
    const paid = order.payment_status === 'captured'
    if (order.id!==orderId || order.created_by!==userId || !cents || recordedCents(order.amount_authorized)!==cents ||
        order.status !== 'submitted' || !intentId || recordedCents(order.amount_refunded??0)!==0 || order.refunded_at!=null ||
        recordedCents(order.amount_captured??0)!==(paid ? cents : 0) ||
        (paid ? !(order.proof_approved_at && Date.parse(order.captured_at)>=Date.parse(order.proof_approved_at) &&
          Date.parse(order.captured_at)<=Date.now()) : order.captured_at!=null) ||
        (action==='reconcile' && !order.proof_approved_at) ||
        !['authorized','captured'].includes(order.payment_status) ||
        !consistentProofDecision(userId, order)) {
      return conflict('Check the existing payment before continuing.')
    }
    if (action !== 'reject' && (!Number.isSafeInteger(order.record_count) || order.record_count < 1 ||
        order.record_count !== order.metadata?.pricing_inputs?.recordCount)) {
      return conflict('Check the mailing quantity before continuing.')
    }
    if (action !== 'reject' && decision.proofRevision !== order.metadata?.proof_sha256) {
      return conflict('Open the current proof before approving.')
    }
    // Check the existing record before reserving a decision or capturing.
    // The new receipt itself must be dated after the actual capture.
    if (action !== 'reject' && !canStageNotice(order.metadata, 'payment')) {
      return conflict('Check the original payment and receipt with support.')
    }
    const intent = await verifiedIntent(supabase, stripe, order, intentId)
    if (action === 'reject') {
      if (order.proof_approved_at || order.payment_status !== 'authorized' ||
          !['requires_capture','canceled'].includes(intent.status)) return conflict('Payment needs review.')
      await reserveDecision(supabase, order, intent, 'release')
      if (intent.status !== 'canceled') {
        const released = await stripe.paymentIntents.cancel(intentId, {}, { idempotencyKey: 'release:' + orderId })
        if (released.status !== 'canceled' || released.id !== intentId ||
            released.metadata.attempt_id !== order.metadata.attempt_id || released.customer !== intent.customer ||
            released.livemode !== intent.livemode) return conflict('Check whether the authorization was released.')
      }
      const { data: releasedOrder, error: releaseError } = await supabase.from('orders')
        .update({ status: 'failed', payment_status: 'canceled', proof_approved_at: null, proof_approved_by: null })
        .eq('id', orderId).eq('created_by', userId).eq('status', 'submitted')
        .eq('payment_status', 'authorized').eq('stripe_payment_intent_id', intentId)
        .eq('metadata->>attempt_id', order.metadata.attempt_id)
        .is('proof_approved_at', null).is('proof_approved_by', null).select('id').single()
      if (releaseError || !releasedOrder) return conflict('Check whether the authorization was released.')
      return NextResponse.json({ status: 'rejected' })
    }

    // A payment check can only confirm a successful earlier capture.
    // Never use it as consent to create a decision or charge the card.
    if (action==='reconcile' && intent.status!=='succeeded') return conflict('Check the original payment with support.')
    if (paid && !await verifiedRefundHistory(supabase,{orderId,intentId,refundedCents:0})) {
      return conflict('Check the existing payment before continuing.')
    }
    if (intent.status === 'succeeded' ? !order.proof_approved_at || intent.amount_received !== cents :
        intent.status !== 'requires_capture' || order.payment_status !== 'authorized') {
      return conflict('Payment needs review.')
    }
    const closed = () => conflict('Proof approval has closed. Contact support to review the original payment hold.')
    if (intent.status !== 'succeeded' && !beforeProofDeadline(order.metadata?.capture_before)) return closed()
    const checkProof = (stage: 'review' | 'capture', approvedAt: string | null) =>
      recheckProduction(supabase, orderId, userId, decision.proofRevision, { original: order, stage, approvedAt })
    const issue = await checkProof('review', order.proof_approved_at ?? null)
    if (issue) return conflict(issue)
    await reserveDecision(supabase, order, intent, 'capture')
    const approvedAt = order.proof_approved_at ?? new Date().toISOString()
    if (!order.proof_approved_at) {
      if (!beforeProofDeadline(order.metadata?.capture_before)) return closed()
      const { data: approved, error: approvalError } = await supabase.from('orders')
        .update({ proof_approved_at: approvedAt, proof_approved_by: userId })
        .eq('id', orderId).eq('created_by', userId).eq('status', 'submitted')
        .eq('stripe_payment_intent_id', intentId).eq('payment_status', 'authorized')
        .eq('metadata->>charge_id', order.metadata.charge_id)
        .eq('metadata->>proof_sha256', decision.proofRevision).eq('metadata->>attempt_id', order.metadata.attempt_id)
        .eq('metadata->>capture_before', order.metadata.capture_before)
        .eq('record_count', order.record_count).eq('total_cost', order.total_cost)
        .eq('amount_authorized', order.amount_authorized).is('refunded_at', null).is('captured_at', null)
        .is('proof_approved_at', null).is('proof_approved_by', null).select('id').maybeSingle()
      if (approvalError) throw approvalError
      if (!approved) return NextResponse.json({ error: 'Proof decision in progress.' }, { status: 409 })
    }
    let current = intent
    if (intent.status !== 'succeeded') {
      const hold = await checkProof('review', approvedAt)
      if (hold) return conflict(hold)
      // Proof checks can outlast the hold. Re-read after them, including on a retry.
      current = await verifiedIntent(supabase, stripe, order, intentId)
      await reserveDecision(supabase, { ...order,proof_approved_by:userId,proof_approved_at:approvedAt }, current, 'capture')
      const lateChange = await checkProof('capture', approvedAt)
      if (lateChange) return conflict(lateChange)
    }
    if (current.status !== 'succeeded' && !beforeProofDeadline(order.metadata?.capture_before)) return closed()
    const captured = current.status === 'succeeded' ? current : await stripe.paymentIntents.capture(
      intentId, { amount_to_capture: cents, expand: ['latest_charge'] }, { idempotencyKey: 'capture:' + orderId }
    )
    if (!confirmedCapture(captured, current)) {
      return NextResponse.json({ error: 'Payment is pending review.' }, { status: 409 })
    }
    // A refund may have been reserved since the first receipt check.
    if (paid && !await verifiedRefundHistory(supabase,{orderId,intentId,refundedCents:0})) {
      return conflict('Check the existing payment with support.')
    }
    const capturedAmount = cents / 100
    const capturedAt = order.captured_at ?? new Date().toISOString()
    const paymentNotice = stageNotice(order.metadata, 'payment')
    if (!paymentNotice) return conflict('Check the original payment and receipt with support.')
    const processing = supabase.from('orders')
      .update({ status: 'processing', payment_status: 'captured', amount_captured: capturedAmount,
        captured_at: capturedAt, metadata: paymentNotice.metadata })
      .eq('id', orderId).eq('created_by', userId).eq('status', 'submitted')
      .eq('stripe_payment_intent_id', intentId).eq('proof_approved_by', userId)
      .eq('proof_approved_at', approvedAt).eq('metadata->>charge_id', order.metadata.charge_id)
      .eq('metadata->>proof_sha256', decision.proofRevision).eq('metadata->>attempt_id', order.metadata.attempt_id)
      .eq('payment_status', order.payment_status)
      .eq('record_count',order.record_count).eq('total_cost',order.total_cost)
      .eq('amount_authorized',order.amount_authorized).is('refunded_at',null)
      .eq('metadata->>capture_before',order.metadata.capture_before)
    if (paymentNotice.previous) processing.eq('metadata->>notice_revision', paymentNotice.previous)
    else processing.is('metadata->>notice_revision', null)
    if (paid) processing.eq('captured_at',order.captured_at).eq('amount_captured',capturedAmount)
    else processing.is('captured_at',null)
    const { data: processed, error: updErr } = await processing.select('id').maybeSingle()
    if (updErr) throw updErr
    if (!processed) return conflict('Refresh this order to check the existing payment.')

    await notifyOrder(supabase, paymentNotice, {
      id: orderId, owner: userId, intent: intentId, amount: capturedAmount, count: order.record_count,
      approvedAt, capturedAt,
    })

    // Fulfillment hand-off. Deliberately non-fatal: the payment is already
    // captured and the customer's approval succeeded, so a dispatch problem
    // (no active print vendor, vendor missing an email) must not surface as a
    // failed approval. It lands in the admin dispatch panel to be retried.
    try {
      const { dispatchOrder } = await import('@/lib/fulfillment/dispatch-service')
      await dispatchOrder({ orderId, actorId: userId, auto: true })
    } catch {
      console.error('Vendor handoff requires review', orderId)
    }

    return NextResponse.json({ status: 'processing' })
  } catch (err) {
    if (err instanceof PaymentConflict) {
      return NextResponse.json({ error: 'Check the existing authorization before retrying.' }, { status: 409 })
    }
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid request', details: err.errors }, { status: 400 })
    }
    console.error('Order approval could not be completed')
    return NextResponse.json({ error: 'Failed to process approval' }, { status: 500 })
  }
})
