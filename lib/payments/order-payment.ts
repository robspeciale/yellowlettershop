import type Stripe from 'stripe'
import type { SupabaseClient } from '@supabase/supabase-js'
import { recordedCents, verifiedRefundHistory } from './refund-history'
import { beforeProofDeadline, proofDeadline } from './proof-deadline'

export class PaymentConflict extends Error {}

export function assertPayment(condition: unknown): asserts condition {
  if (!condition) throw new PaymentConflict('Payment requires reconciliation')
}

export function providerMode(live: boolean, key = process.env.STRIPE_SECRET_KEY) {
  return !!key && (live ? /^(sk|rk)_live_/ : /^(sk|rk)_test_/).test(key)
}

export function isChargeId(value: unknown): value is string {
  return typeof value === 'string' && /^\S+$/.test(value)
}

function matchingCharge(intent: Stripe.PaymentIntent) {
  const charge = intent.latest_charge
  if (!charge || typeof charge === 'string' || !isChargeId(charge.id) || charge.payment_intent !== intent.id ||
      charge.disputed !== false || charge.currency !== 'usd' || intent.currency !== 'usd' ||
      !intent.customer || charge.customer !== intent.customer || charge.amount !== intent.amount) return null
  return charge
}

export function deadline(intent: Stripe.PaymentIntent) {
  const charge = matchingCharge(intent)
  if (!charge || intent.status !== 'requires_capture' || intent.capture_method !== 'manual' ||
      charge.captured !== false || charge.amount_captured !== 0 || charge.amount_refunded !== 0) return null
  const cutoff = charge.payment_method_details?.card?.capture_before
  if (!cutoff || !Number.isSafeInteger(cutoff) || cutoff <= 0) return null
  const date = new Date(cutoff * 1000)
  return Number.isFinite(date.getTime()) ? date.toISOString() : null
}

export function confirmedCapture(intent: Stripe.PaymentIntent, original: Stripe.PaymentIntent) {
  const charge = matchingCharge(intent)
  const previous = matchingCharge(original)
  return !!charge && !!previous && charge.id === previous.id && charge.captured === true &&
    charge.amount_captured === original.amount && charge.amount_refunded === 0 &&
    intent.id === original.id && intent.status === 'succeeded' && intent.amount_received === original.amount &&
    intent.amount === original.amount && intent.customer === original.customer && intent.livemode === original.livemode &&
    intent.capture_method === 'manual' && intent.metadata.attempt_id === original.metadata.attempt_id &&
    intent.metadata.user_id === original.metadata.user_id && intent.metadata.quote_revision === original.metadata.quote_revision
}

export type PaymentOrder = {
  id: string; created_by: string; stripe_payment_intent_id: string
  payment_status: string; total_cost: number; amount_authorized: number
  proof_approved_by?: string | null; proof_approved_at?: string | null
  amount_captured: number | null; amount_refunded: number | null
  metadata: { attempt_id?: string; capture_before?: string; charge_id?: string; pricing_inputs?: { quoteRevision?: string },
    order_state?: { payment?: { paymentIntentId?: string; livemode?: boolean; quoteRevision?: string } } }
}

export function matchOrder(row: PaymentOrder, intentId: string) {
  const payment = row.metadata?.order_state?.payment
  const revision = row.metadata?.pricing_inputs?.quoteRevision
  const cents = recordedCents(row.total_cost)
  assertPayment(row.id && row.created_by && row.stripe_payment_intent_id === intentId &&
    payment?.paymentIntentId === intentId && typeof payment.livemode === 'boolean' &&
    providerMode(payment.livemode) && revision && revision === payment.quoteRevision &&
    cents !== null && cents > 0 && recordedCents(row.amount_authorized) === cents)
  return { revision, cents, live: payment.livemode }
}

export async function verifiedIntent(db: SupabaseClient, api: Stripe, order: PaymentOrder, id: string) {
  const { revision, cents, live } = matchOrder(order, id)
  const { attempt_id: attemptId, charge_id: chargeId } = order.metadata
  assertPayment(attemptId && isChargeId(chargeId))
  const attempt = await db.from('checkout_attempts').select('decision').match({
    id: attemptId, order_id: order.id, owner_id: order.created_by, intent_id: id, charge_id: chargeId,
    quote_revision: revision, amount_cents: cents,
  }).single()
  assertPayment(!attempt.error && attempt.data)
  if (['captured', 'refunded'].includes(order.payment_status)) assertPayment(attempt.data.decision === 'capture')
  const profile = await db.from('user_profiles').select('stripe_customer_id').eq('user_id', order.created_by).single()
  assertPayment(!profile.error && profile.data?.stripe_customer_id)
  const pi = await api.paymentIntents.retrieve(id, { expand: ['latest_charge'] })
  assertPayment(pi.id === id && pi.metadata.user_id === order.created_by && pi.metadata.attempt_id === attemptId &&
    pi.customer === profile.data.stripe_customer_id && pi.currency === 'usd' &&
    pi.amount === cents && pi.capture_method === 'manual' && pi.livemode === live &&
    (!pi.metadata.order_id || pi.metadata.order_id === order.id) && pi.metadata.quote_revision === revision)
  const charge = pi.latest_charge
  assertPayment(charge && typeof charge !== 'string' && charge.id === chargeId &&
    charge.payment_intent === id && charge.customer === pi.customer)
  return pi
}

// A dispute or provider-side refund may precede its local webhook.
export async function verifyHandoffPayment(db: SupabaseClient, api: Stripe, order: PaymentOrder) {
  assertPayment(order.payment_status === 'captured' && order.metadata?.charge_id &&
    recordedCents(order.amount_refunded ?? 0) === 0)
  // A refund may still be reserved even when both charge totals show zero.
  const snapshot = { orderId:order.id, intentId:order.stripe_payment_intent_id, refundedCents:0 }
  assertPayment(await verifiedRefundHistory(db, snapshot))
  const intent = await verifiedIntent(db, api, order, order.stripe_payment_intent_id)
  assertPayment(confirmedCapture(intent, intent) && recordedCents(order.amount_captured) === intent.amount &&
    recordedCents(order.total_cost) === intent.amount && recordedCents(order.amount_authorized) === intent.amount)
  // Only a settled intent may reach this read-only decision check.
  await reserveDecision(db,order,intent,'capture')
  assertPayment(await verifiedRefundHistory(db, snapshot))
}

export async function reserveDecision(db: SupabaseClient, order: PaymentOrder, intent: Stripe.PaymentIntent,
  decision: 'capture' | 'release') {
  const charge = intent.latest_charge
  assertPayment(charge && typeof charge !== 'string' && isChargeId(charge.id) && charge.id === order.metadata.charge_id)
  const key = { order_id: order.id, owner_id: order.created_by, intent_id: intent.id, charge_id: charge.id,
    quote_revision: intent.metadata.quote_revision, amount_cents: intent.amount, id: intent.metadata.attempt_id }
  assertPayment(key.id && key.id === order.metadata.attempt_id)
  const found = await db.from('checkout_attempts').select('decision,decided_at,capture_before').match(key).single()
  const cutoff=proofDeadline(order.metadata.capture_before)
  assertPayment(!found.error && found.data && cutoff && proofDeadline(found.data.capture_before)===cutoff)
  if (decision === 'capture' && intent.status === 'succeeded') {
    assertPayment(confirmedCapture(intent, intent))
  } else if (decision === 'capture') {
    const before = deadline(intent)
    assertPayment(before && Date.parse(before) === Date.parse(found.data.capture_before) &&
      order.metadata.capture_before && Date.parse(before) === Date.parse(order.metadata.capture_before) &&
      beforeProofDeadline(before) && intent.amount_capturable === intent.amount)
  }
  // A capture reservation is not proof approval. If the first worker stopped
  // between the two writes, no retry may turn it into customer consent.
  const approvedAt=order.proof_approved_at
  const reserved=found.data.decided_at
  if (decision==='release') {
    const source=matchingCharge(intent)
    assertPayment(approvedAt==null && order.proof_approved_by==null && source && source.captured===false &&
      source.amount_captured===0 && source.amount_refunded===0 &&
      (intent.status==='canceled' || (intent.status==='requires_capture' &&
        proofDeadline(deadline(intent))===cutoff && intent.amount_capturable===intent.amount)))
  }
  if (found.data.decision === decision) {
    assertPayment(typeof reserved==='string' && Date.parse(reserved)<=Date.now())
    if (decision==='capture') {
      assertPayment(approvedAt && order.proof_approved_by===order.created_by &&
        Date.parse(reserved)<=Date.parse(approvedAt) && Date.parse(approvedAt)<=Date.now() &&
        beforeProofDeadline(order.metadata.capture_before,Date.parse(approvedAt)) &&
        Date.parse(found.data.capture_before)===Date.parse(order.metadata.capture_before??''))
    }
    return
  }
  assertPayment(approvedAt==null && order.proof_approved_by==null && reserved==null &&
    found.data.decision==null && (intent.status === 'requires_capture' ||
    (decision === 'release' && intent.status === 'canceled')))
  const saved = await db.from('checkout_attempts').update({ decision, decided_at: new Date().toISOString() })
    .match(key).eq('capture_before',found.data.capture_before)
    .is('decision', null).is('decided_at', null).select('id').single()
  assertPayment(!saved.error && saved.data)
}

export async function applyRefund(db: SupabaseClient, refund: Stripe.Refund, orderId: string, intentId: string) {
  const id = refund.metadata?.operation_id
  const status = refund.status === 'requires_action' ? 'pending' : refund.status
  assertPayment(id && isChargeId(refund.id) && refund.payment_intent === intentId && refund.currency === 'usd' &&
    status && ['pending','failed','canceled','succeeded'].includes(status))
  const key = { id, order_id: orderId, intent_id: intentId, amount_cents: refund.amount }
  const read = () => db.from('refund_operations').select('status,provider_id').match(key).single()
  const { data, error } = await read()
  assertPayment(!error && data && (!data.provider_id || data.provider_id === refund.id))
  if (status === data.status && refund.id === data.provider_id) return status
  assertPayment(['reserved','pending'].includes(data.status))
  const saved = await db.from('refund_operations').update({ provider_id: refund.id, status })
    .match(key).eq('status', data.status).select('id').maybeSingle()
  if (saved.error || !saved.data) {
    const retry = await read()
    assertPayment(!retry.error && retry.data?.provider_id === refund.id && retry.data.status === status)
  }
  return status
}

type RefundRequest = { paymentIntentId: string; operationId: string; amount: number; expectedRefundedCents: number; reason?: string }
export async function refundPayment(db: SupabaseClient, api: Stripe, actor: string, orderId: string, request: RefundRequest) {
  const { paymentIntentId: intentId, operationId: id, amount, reason } = request
  const order = await db.from('orders').select('*').eq('id', orderId).eq('stripe_payment_intent_id', intentId).single()
  assertPayment(!order.error && order.data?.id === orderId && Number.isSafeInteger(amount) && amount > 0)
  const { cents } = matchOrder(order.data, intentId)
  const operation = { id, order_id: orderId, intent_id: intentId, actor_id: actor, amount_cents: amount }
  const prior = await db.from('refund_operations').select('*').eq('id', id).maybeSingle()
  assertPayment(!prior.error)
  if (prior.data) {
    assertPayment(Object.entries(operation).every(([k,v]) => prior.data[k] === v) &&
      (reason ?? null) === prior.data.staff_note)
    // Never issue a second request or claim a terminal result without a receipt.
    if (prior.data.status === 'reserved') {
      assertPayment(prior.data.provider_id == null)
      return 'reserved'
    }
    assertPayment(['pending','failed','canceled','succeeded'].includes(prior.data.status) &&
      isChargeId(prior.data.provider_id))
    return prior.data.status as string
  }
  const refunded = recordedCents(order.data.amount_refunded ?? 0)
  assertPayment(order.data.payment_status === 'captured' && recordedCents(order.data.amount_captured) === cents &&
    recordedCents(order.data.total_cost) === cents && refunded !== null && request.expectedRefundedCents === refunded &&
    amount <= cents - refunded)
  const snapshot = {orderId,intentId,refundedCents:refunded}
  assertPayment(await verifiedRefundHistory(db,snapshot))
  const pi = await verifiedIntent(db, api, order.data, intentId)
  const charge = matchingCharge(pi)
  assertPayment(pi.status === 'succeeded' && pi.amount_received === cents && charge &&
    charge.captured && charge.amount_refunded === refunded && charge.amount_captured === cents)
  const reservation = await db.from('refund_operations').insert({ ...operation, staff_note: reason ?? null })
    .select('id').single()
  assertPayment(!reservation.error && reservation.data?.id === id)
  // A competing reservation can land between the first read and the insert.
  // Preserve both records on conflict. Only the sole verified claim may proceed.
  assertPayment(await verifiedRefundHistory(db,{...snapshot,reservation:operation}))
  const refund = await api.refunds.create({ charge: charge.id, amount,
    metadata: { operation_id: id } }, { idempotencyKey: 'refund:' + id })
  assertPayment(refund.metadata?.operation_id === id && refund.charge === charge.id && refund.amount === amount)
  return applyRefund(db, refund, orderId, intentId)
}
