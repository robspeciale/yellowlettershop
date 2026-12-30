import type Stripe from 'stripe'
import type { SupabaseClient } from '@supabase/supabase-js'
import { recordHold, recordIntent } from './checkout-attempt'
import { applyRefund, assertPayment as check, deadline, isChargeId, providerMode, verifiedIntent } from './order-payment'

// A customer may finish a card challenge without returning to submit the order.
// Keep evidence on the original attempt. Only a submitted order can finish reconciliation.
async function recoverAttempt(db: SupabaseClient, api: Stripe, eventIntent: Stripe.PaymentIntent) {
  const key = { id: eventIntent.metadata.attempt_id, owner_id: eventIntent.metadata.user_id,
    quote_revision: eventIntent.metadata.quote_revision, amount_cents: eventIntent.amount }
  check(key.id && key.owner_id && key.quote_revision && eventIntent.currency === 'usd' &&
    eventIntent.capture_method === 'manual' && !eventIntent.metadata.order_id && providerMode(eventIntent.livemode))
  const { data, error } = await db.from('checkout_attempts').select('*').match(key)
    .is('order_id', null).is('decision', null).single()
  check(!error && data && (!data.intent_id || data.intent_id === eventIntent.id))
  const profile = await db.from('user_profiles').select('stripe_customer_id').eq('user_id', key.owner_id).single()
  check(!profile.error && profile.data?.stripe_customer_id && profile.data.stripe_customer_id === eventIntent.customer)
  const pi = await api.paymentIntents.retrieve(eventIntent.id, { expand: ['latest_charge'] })
  check(pi.id === eventIntent.id && pi.customer === eventIntent.customer && pi.livemode === eventIntent.livemode &&
    pi.currency === 'usd' && pi.capture_method === 'manual' && !pi.metadata.order_id &&
    pi.metadata.attempt_id === key.id && pi.metadata.user_id === key.owner_id &&
    pi.metadata.quote_revision === key.quote_revision && pi.amount === key.amount_cents)
  if (eventIntent.status === 'requires_capture' || pi.status === 'requires_capture') {
    const source = eventIntent.latest_charge
    const chargeId = typeof source === 'string' ? source : source?.id
    check(eventIntent.status === 'requires_capture' && pi.status === 'requires_capture' &&
      isChargeId(chargeId) && pi.latest_charge && typeof pi.latest_charge !== 'string' && pi.latest_charge.id === chargeId)
  }
  if (!data.intent_id) await recordIntent(db, data, pi.id)
  if (pi.status === 'requires_capture') check(await recordHold(db, { ...data, intent_id: pi.id }, pi))
}

async function reconcile(db: SupabaseClient, api: Stripe, event: Stripe.Event) {
  const type: string = event.type
  const isIntent = ['payment_intent.succeeded', 'payment_intent.payment_failed', 'payment_intent.canceled',
    'payment_intent.amount_capturable_updated'].includes(type)
  const isRefund = type.startsWith('refund.') || type === 'charge.refund.updated'
  if (type.startsWith('charge.dispute.')) throw new Error('Dispute requires review')
  if (!isIntent && !isRefund && type !== 'charge.refunded') return
  const object = event.data.object as Stripe.PaymentIntent | Stripe.Refund | Stripe.Charge
  const id = isIntent ? object.id : (object as Stripe.Refund).payment_intent
  check(typeof id === 'string' && id)
  const { data: order, error } = await db.from('orders').select('*').eq('stripe_payment_intent_id', id).maybeSingle()
  check(!error)
  if (!order && isIntent) await recoverAttempt(db, api, object as Stripe.PaymentIntent)
  check(order)
  const pi = await verifiedIntent(db, api, order, id)
  const save = async (patch: Record<string, unknown>) => {
    const result = await db.from('orders').update(patch)
      .match({ id: order.id, created_by: order.created_by, stripe_payment_intent_id: id,
        status: order.status, payment_status: order.payment_status, total_cost: order.total_cost })
      .select('id').single()
    check(!result.error && result.data)
  }
  if (pi.status !== 'succeeded') {
    check(isIntent && !['captured','refunded'].includes(order.payment_status))
    if (pi.status === 'requires_capture') {
      const before = deadline(pi)
      check(before && Date.parse(before) > Date.now() && Date.parse(before) === Date.parse(order.metadata.capture_before) &&
        pi.amount_capturable === pi.amount && order.payment_status === 'authorized')
      return
    }
    const next = pi.status === 'canceled' ? 'canceled'
      : pi.status === 'requires_payment_method' && pi.last_payment_error ? 'failed' : null
    check(next)
    if (order.payment_status === next) return
    check(['pending','authorized','failed'].includes(order.payment_status) && order.status === 'submitted')
    return save({ payment_status: next, status: 'failed' })
  }
  const charge = pi.latest_charge
  check(charge && typeof charge !== 'string' && charge.id && charge.captured && charge.disputed === false &&
    charge.amount === pi.amount &&
    charge.payment_intent === id && charge.currency === 'usd' && charge.customer === pi.customer &&
    charge.amount_captured === pi.amount && pi.amount_received === pi.amount)
  if (type === 'charge.refunded') check(charge.id === object.id)
  if (!['captured','refunded'].includes(order.payment_status)) {
    check(order.payment_status === 'authorized' && !order.amount_refunded &&
      order.status === 'submitted' && order.proof_approved_at && order.proof_approved_by === order.created_by)
    const reserved = await db.from('checkout_attempts').select('id')
      .match({ id: pi.metadata.attempt_id, order_id: order.id, intent_id: id, decision: 'capture' }).single()
    check(!reserved.error && reserved.data)
    // Keep fulfillment separate. A replay cannot place another print job.
    await save({ payment_status: 'captured', amount_captured: pi.amount_received / 100,
      captured_at: order.captured_at ?? new Date().toISOString() })
  } else {
    check(Math.round(Number(order.amount_captured) * 100) === pi.amount_received)
  }
  if (!isRefund && type !== 'charge.refunded' && !charge.amount_refunded) {
    check(!Number(order.amount_refunded))
    return
  }
  let matched = !isRefund
  for await (const refund of api.refunds.list({ charge: charge.id, limit: 100 })) {
    check(refund.charge === charge.id)
    if (refund.id === object.id) matched = true
    await applyRefund(db, refund, order.id, id)
  }
  check(matched)
  const totals = await db.from('orders').select('amount_refunded').eq('id', order.id).single()
  check(!totals.error && totals.data && Math.round(Number(totals.data.amount_refunded ?? 0) * 100) === charge.amount_refunded)
}

export async function processWebhookEvent(db: SupabaseClient, api: Stripe, event: Stripe.Event) {
  check(providerMode(event.livemode))
  const key = { stripe_event_id: event.id, event_type: event.type }
  const receipt = await db.from('webhook_events').upsert(key, { onConflict: 'stripe_event_id', ignoreDuplicates: true })
  check(!receipt.error)
  const read = () => db.from('webhook_events').select('id,processed_at').match(key).single()
  const existing = await read()
  check(!existing.error && existing.data)
  if (existing.data.processed_at) return
  await reconcile(db, api, event)
  const done = await db.from('webhook_events').update({ processed_at: new Date().toISOString() })
    .eq('id', existing.data.id).is('processed_at', null).select('id').maybeSingle()
  check(!done.error)
  if (!done.data) {
    const concurrent = await read()
    check(!concurrent.error && concurrent.data?.processed_at)
  }
}
