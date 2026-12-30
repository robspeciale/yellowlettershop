import type { SupabaseClient } from '@supabase/supabase-js'
import type Stripe from 'stripe'
import type { TrustedQuote } from '@/lib/orders/trusted-checkout'
import { deadline, isChargeId, providerMode } from './order-payment'
import { z } from 'zod'
import { draftOrder } from '@/lib/orders/draft-order'
import { checkoutPin, matchesCheckoutPin, receiptFields } from './checkout-pin'

export const reviewPayment = 'Check the previous payment before trying again. No new payment was requested.'
export type Attempt = {
  id: string; owner_id: string; draft_id: string; quote_revision: string; amount_cents: number
  intent_id: string | null; order_id: string | null; decision: string | null; created_at: string
  capture_before: string | null; charge_id: string | null
}

export function matchesAttempt(row: Attempt, owner: string, draft: string, quote: TrustedQuote, intent?: string) {
  // A missing column means the database cannot persist a new hold safely yet.
  const hasEvidence = row.capture_before === null ? row.charge_id === null :
    isChargeId(row.charge_id) && !!row.intent_id && Number.isFinite(Date.parse(row.capture_before))
  return hasEvidence && matchesCheckoutPin(row, draft, quote) && row.owner_id === owner && row.draft_id === draft &&
    row.quote_revision === quote.quoteRevision && row.amount_cents === quote.amountCents &&
    !row.order_id && !row.decision && (!intent || row.intent_id === intent)
}

export async function checkoutAttempt(db: SupabaseClient, owner: string, state: Record<string, unknown>,
  quote: TrustedQuote, intent?: string, signal?: AbortSignal): Promise<Attempt | null> {
  const id = z.string().uuid().safeParse(state.orderId)
  const pin = checkoutPin(quote)
  if (!id.success || !pin) return null
  const draft = await db.from('order_drafts').select('id')
    .eq('user_id', owner).eq('id', id.data).eq('status', 'active')
    .gt('expires_at', new Date().toISOString()).maybeSingle()
  if (draft.error || !draft.data) return null
  const prior = await draftOrder(db, owner, id.data)
  if (prior.status === 'review' || (prior.status === 'found' && prior.intent !== intent)) return null
  if (signal?.aborted) return null
  if (!intent) {
    const { error } = await db.from('checkout_attempts').upsert({
      draft_id: id.data, owner_id: owner, quote_revision: quote.quoteRevision, amount_cents: quote.amountCents,
      ...pin,
    }, { onConflict: 'draft_id', ignoreDuplicates: true })
    // A save or a replacement PDF may have committed while we waited.
    if (error?.code === '23503' || error?.code === '23514') return null
    if (error) throw new Error('Cannot reserve checkout')
  }
  const { data, error } = await db.from('checkout_attempts').select('*')
    .eq('draft_id', id.data).eq('owner_id', owner).maybeSingle()
  if (error || !data || !matchesAttempt(data, owner, id.data, quote, intent)) return null
  const age = Date.now() - Date.parse(data.created_at)
  if (!data.intent_id && !(age >= 0 && age < 60 * 60_000)) return null
  return data
}

export async function recordIntent(db: SupabaseClient, attempt: Attempt, intentId: string) {
  const key = { id: attempt.id, owner_id: attempt.owner_id, draft_id: attempt.draft_id,
    quote_revision: attempt.quote_revision, amount_cents: attempt.amount_cents, ...receiptFields(attempt) }
  const { data, error } = await db.from('checkout_attempts').update({ intent_id: intentId })
    .match(key).is('order_id', null).is('decision', null)
    .is('intent_id', null).select('id').maybeSingle()
  if (error) throw new Error('Payment reference not saved')
  if (data) return
  const other = await db.from('checkout_attempts').select('id')
    .match(key).eq('intent_id', intentId).is('order_id', null).is('decision', null).single()
  if (other.error || !other.data) throw new Error('Payment reference conflict')
}

// An authorization can outlive a lost browser response or failed order insert.
// Record the charge and deadline atomically. A retry must agree with both.
export async function recordHold(db: SupabaseClient, attempt: Attempt, intent: Stripe.PaymentIntent) {
  const before = deadline(intent)
  const charge = intent.latest_charge
  if (!before || !charge || typeof charge === 'string' || Date.parse(before) <= Date.now() || !providerMode(intent.livemode) ||
      !attempt.intent_id || intent.id !== attempt.intent_id || intent.metadata.attempt_id !== attempt.id ||
      intent.metadata.user_id !== attempt.owner_id || intent.metadata.quote_revision !== attempt.quote_revision ||
      intent.amount !== attempt.amount_cents || intent.amount_capturable !== attempt.amount_cents ||
      attempt.order_id || attempt.decision) return null
  const key = { id: attempt.id, draft_id: attempt.draft_id, owner_id: attempt.owner_id, intent_id: intent.id,
    quote_revision: attempt.quote_revision, amount_cents: attempt.amount_cents, ...receiptFields(attempt) }
  if (attempt.capture_before === null && attempt.charge_id === null) {
    const written = await db.from('checkout_attempts').update({ capture_before: before, charge_id: charge.id })
      .match(key).is('order_id', null).is('decision', null).is('capture_before', null).is('charge_id', null)
      .select('id').maybeSingle()
    if (written.error) return null
    if (written.data) return Date.parse(before) > Date.now() ? before : null
  } else if (attempt.charge_id !== charge.id || !attempt.capture_before ||
      Date.parse(attempt.capture_before) !== Date.parse(before)) {
    return null
  }
  const existing = await db.from('checkout_attempts').select('capture_before').match(key)
    .eq('charge_id', charge.id).is('order_id', null).is('decision', null).single()
  return !existing.error && existing.data && Date.parse(existing.data.capture_before) === Date.parse(before) &&
    Date.parse(before) > Date.now() ? before : null
}
