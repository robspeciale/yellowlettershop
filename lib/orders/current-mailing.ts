import type { SupabaseClient } from '@supabase/supabase-js'
import { isDeepStrictEqual } from 'node:util'
import { isChargeId, matchOrder, type PaymentOrder } from '../payments/order-payment'
import { beforeProofDeadline } from '../payments/proof-deadline'
import { previewLifetimeMs } from './preview-retention'
import { loadPricingConfig } from './pricing-config'
import { loadTrustedCheckout } from './trusted-checkout'

export const mailingHold = 'This order needs review. Check the payment, recipients, price and proof before proceeding.'

type Row = Record<string, unknown>
export type MailingOrder = PaymentOrder & {
  status: string
  record_count: number
  captured_at?: string | null
  refunded_at?: string | null
  mail_class?: string | null
  postage_type?: string | null
  proof_urls?: unknown
  proof_approved_by?: string | null
  proof_approved_at?: string | null
  metadata: PaymentOrder['metadata'] & {
    validation_job_id?: string
    proof_sha256?: string
    checkout_review?: { pdfHash?: string; approvedAt?: string; amountCents?: number; expiresAt?: string }
    order_state?: Row & { approval?: { approvedBy?: string; quoteRevision?: string; approvedAt?: string } }
  }
}

// Compare the original order, including the approval and payment linkage. A
// proof of static artwork can be identical across two different recipient lists.
export function sameMailing(order: MailingOrder, original: MailingOrder, approvedAt = original.proof_approved_at) {
  if (order.id !== original.id || order.created_by !== original.created_by || order.status !== original.status ||
      order.stripe_payment_intent_id !== original.stripe_payment_intent_id || order.payment_status !== original.payment_status ||
      order.amount_captured !== original.amount_captured || order.amount_refunded !== original.amount_refunded ||
      order.captured_at !== original.captured_at || order.refunded_at !== original.refunded_at ||
      order.total_cost !== original.total_cost || order.amount_authorized !== original.amount_authorized ||
      order.mail_class !== original.mail_class || order.postage_type !== original.postage_type ||
      order.record_count !== original.record_count || !isDeepStrictEqual(order.proof_urls, original.proof_urls) ||
      !isDeepStrictEqual(order.metadata, original.metadata)) return false
  if (approvedAt == null) return order.proof_approved_at == null && order.proof_approved_by == null
  return order.proof_approved_by === original.created_by && !!order.proof_approved_at &&
    Date.parse(order.proof_approved_at) === Date.parse(approvedAt)
}

// Only the server's current quote with the same approved inputs may supply
// artwork. Never replace an old selection with the latest contents of a list.
export async function currentMailing(db: SupabaseClient, order: MailingOrder) {
  const { cents, revision } = matchOrder(order, order.stripe_payment_intent_id)
  const state = order.metadata.order_state
  const receipt = order.metadata.checkout_review
  const hold = { ok: false as const, error: mailingHold }
  if (!state || state.approval?.approvedBy !== order.created_by || state.approval.quoteRevision !== revision ||
      !receipt?.approvedAt || receipt.approvedAt !== state.approval.approvedAt || receipt.amountCents !== cents ||
      !receipt.pdfHash || !/^[a-f0-9]{64}$/.test(receipt.pdfHash) || order.amount_refunded ||
      (order.payment_status === 'authorized' && order.amount_captured) ||
      (order.payment_status === 'captured' && Math.round(Number(order.amount_captured) * 100) !== cents)) return hold

  // A checkout sample may have expired since submission. The original decision
  // must have been inside its review window. Never restart that window.
  const approved = Date.parse(receipt.approvedAt)
  const expiry = Date.parse(receipt.expiresAt ?? '')
  if (!(expiry - previewLifetimeMs <= approved && approved < expiry && approved <= Date.now()) ||
      (order.proof_approved_at != null && !(Date.parse(order.proof_approved_at) >= approved))) return hold
  const quote = await loadTrustedCheckout(db, order.created_by, state, await loadPricingConfig(db), true, true)
  if (!quote.ok) return quote
  if (!quote.product || quote.amountCents !== cents || quote.recordCount !== order.record_count ||
      quote.quoteRevision !== revision || quote.jobId !== order.metadata.validation_job_id ||
      order.mail_class !== quote.mailingOptions.serviceLevel ||
      (order.postage_type ?? null) !== (quote.mailingOptions.postageType ?? null) ||
      !isDeepStrictEqual(quote.mailingOptions, state.mailingOptions)) return hold
  if (quote.product.format === 'postcard_4x6' && order.metadata.proof_sha256 &&
      order.metadata.proof_sha256 !== receipt.pdfHash) return hold
  return quote
}

export async function unchangedOrder(db: SupabaseClient, original: MailingOrder) {
  const { data, error } = await db.from('orders').select('*')
    .eq('id', original.id).eq('created_by', original.created_by).single()
  return !error && !!data && sameMailing(data, original)
}

// A proof retry can be hours after payment authorization. Read the original
// local hold, never extend it, and leave cancellation available if in doubt.
export async function readyForProof(db: SupabaseClient, order: MailingOrder) {
  const { attempt_id: id, charge_id, capture_before } = order.metadata
  if (!id || !isChargeId(charge_id) || !beforeProofDeadline(capture_before) || order.amount_refunded ||
      order.captured_at!=null || order.refunded_at!=null ||
      order.amount_captured || order.proof_approved_by || order.metadata.proof_sha256) return null
  const { revision, cents } = matchOrder(order, order.stripe_payment_intent_id)
  const { data, error } = await db.from('checkout_attempts').select('capture_before,decision,decided_at').match({
    id, charge_id, order_id: order.id, owner_id: order.created_by, intent_id: order.stripe_payment_intent_id,
    quote_revision: revision, amount_cents: cents,
  }).single()
  if (error || !data || data.decision !== null || data.decided_at !== null || !capture_before ||
      Date.parse(data.capture_before) !== Date.parse(capture_before)) return null
  const current = await currentMailing(db, order)
  if (!current.ok || !await unchangedOrder(db, order) || !beforeProofDeadline(capture_before)) return null
  return current
}
