import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { evaluateOwnedFinishedJob, extractValidationJobId } from './validation-job'
import { excludedAddressIssue, ownedRecipientJob, recipientIssue } from './recipient-check'
import { currentOrderSender } from './current-sender'
import { canRetryDispatch } from './dispatch-controls'
import type { MailingReview } from './order-summary'

export type MailingEvidence = {
  id: string
  status: string
  payment_status: string | null
  record_count: number | null
  metadata: unknown
}

const attempt = z.object({
  id: z.string().uuid(), order_id: z.string().uuid(), vendor_id: z.string().uuid(),
  status: z.enum(['sending','sent','accepted','in_production','shipped','delivered','failed']),
  dispatched_at: z.string().datetime({ offset: true }),
  review_hold: z.unknown(), package: z.object({ reviewHold: z.unknown() }).nullish(),
})

// Row 21 is an overflow sentinel. A limited read must never make an older
// unresolved handoff disappear or authorize creation of an unreviewable row.
export const dispatchReadLimit = 21
const history = z.array(attempt).max(dispatchReadLimit - 1)

// Both the raw staff package and the narrower history projection can carry
// a receipt. Even apiTest=false is written only after Redstone responds.
export function handoffEvidence(row: Record<string, unknown>) {
  const p = row.package as Record<string, unknown> | undefined
  return [
    row.accepted_at, row.shipped_at, row.delivered_at, row.tracking_number, row.tracking_carrier,
    row.review_hold, row.notice, row.job_id, row.correction, row.supplier_pdf, row.proof_revision,
    row.api_test, row.outcome, row.due_date, row.job_type,
    p?.reviewHold, p?.shipmentNotice, p?.supplierJobId, p?.trackingCorrection,
    p?.supplierProofSha256, p?.proofRevision, p?.apiTest, p?.outcome, p?.dueDate, p?.jobType,
  ].some(value => value != null)
}

export function safeStagingFailure(row: Record<string, unknown>) {
  if (row.status !== 'failed' || handoffEvidence(row)) return false
  if (row.package != null) {
    if (!canRetryDispatch(row.package)) return false
    if (row.can_retry === undefined && row.retry_stage === undefined) return true
  }
  return row.can_retry === true && row.retry_stage === 'file_staging'
}

export function consistentAttempts(orderId: string, rows: unknown): rows is Record<string, unknown>[] {
  if (!Array.isArray(rows)) return false
  const checked = history.safeParse(rows)
  if (!checked.success) return false
  const seen = new Set<string>()
  let newer = Infinity
  for (const [index, row] of checked.data.entries()) {
    const id = row.id.toLowerCase()
    const time = Date.parse(row.dispatched_at)
    if (row.order_id !== orderId || seen.has(id) || !Number.isFinite(time) || time >= newer ||
        (index > 0 && !safeStagingFailure(rows[index]))) return false
    seen.add(id)
    newer = time
  }
  return true
}

export function recordedMailingReview(hold: unknown): MailingReview | undefined {
  if (hold == null) return
  return hold === 'excluded_address' ? 'excluded' : 'production'
}

// Passive status check only. Never request a new validation, contact Stripe,
// create a proof or rebuild the selection from the customer's current list.
export async function pendingMailingReview(db: SupabaseClient, owner: string,
  order: MailingEvidence): Promise<MailingReview | undefined> {
  if (!['submitted', 'processing'].includes(order.status) ||
      !['authorized', 'captured'].includes(order.payment_status ?? '')) return
  const data = order.metadata as { validation_job_id?: unknown; order_state?: Record<string, unknown> } | null
  const state = data?.order_state
  if (!owner || !state || !Number.isSafeInteger(order.record_count) || !order.record_count) return 'unverified'
  const id = extractValidationJobId(state)
  if (!id || data.validation_job_id !== id) return 'unverified'
  try {
    const { data: job, error } = await ownedRecipientJob(db, owner, id)
    if (error || !job || job.id !== id) return 'unverified'
    const selected = evaluateOwnedFinishedJob(job, owner)
    if (!selected.ok || selected.recordCount !== order.record_count) return 'unverified'
    const issue = await recipientIssue(db, owner, state, job, selected.recipients, true)
    if (issue) return issue === excludedAddressIssue ? 'excluded' : 'unverified'
  } catch {
    // Even if a lookup fails, preserve access to the original private proof.
    console.error('Unable to verify recipients for order review')
    return 'unverified'
  }
  // A recipient hold takes precedence. Compare the original sender without
  // replacing the saved selection or regenerating the customer's proof.
  try {
    if (!await currentOrderSender(db, owner, state)) return 'sender'
  } catch {
    console.error('Unable to verify sender for order review')
    return 'sender'
  }
}
