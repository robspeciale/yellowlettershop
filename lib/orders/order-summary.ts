// Pure helpers shared by the orders list/detail APIs and the status page.
// Reads the normalized (DB1-model) orders columns and derives a customer-facing
// timeline from order_status + proof_approved_at + payment_status.

export type MailingReview = 'excluded' | 'unverified' | 'sender' | 'production'

export interface OrderSummary {
  /** Only a reason code and verified hold action may reach the owner. */
  mailingReview?: MailingReview
  canReleaseMailingHold?: true
  // A reason for pausing actions. No payment or approval identifier reaches the browser.
  paymentReview?: 'restore_link' | 'capture_interrupted' | 'release_pending' | 'unverified'
  id: string
  status: string // normalized storage status, replaced by review for an unverified claim
  displayStatus: string // derived timeline step (see ORDER_STATUS_STEPS)
  submittedAt: string | null
  proofUrl: string | null
  proofRevision?: string
  /** Only the owner detail API projects the cutoff for an active hold. */
  proofApprovalDeadline?: string | null
  proofApprovedAt: string | null
  paymentStatus: string | null
  amountAuthorized: number | null
  amountCaptured: number | null
  total: number
  totalUnavailable?: true
  recordCount: number
  mailClass: string | null
  postageType: string | null
  /** From the order's vendor dispatch, once the vendor reports shipment. */
  trackingNumber: string | null
  trackingCarrier: string | null
}

/** Tracking fields off the latest order_dispatches row, when one exists. */
export interface DispatchTracking {
  tracking_number?: string | null
  tracking_carrier?: string | null
}

/** Customer-facing happy-path timeline (display order). */
export const ORDER_STATUS_STEPS = [
  { status: 'submitted', label: 'Order submitted' },
  { status: 'proof_ready', label: 'Proof ready for review' },
  { status: 'proof_approved', label: 'Proof approved' },
  { status: 'processing', label: 'Processing' },
  { status: 'shipped', label: 'Mailed' },
  { status: 'completed', label: 'Delivered' },
] as const

/** Index of a derived displayStatus on the timeline; -1 for off-path states. */
export function statusProgress(displayStatus: string): number {
  return ORDER_STATUS_STEPS.findIndex((s) => s.status === displayStatus)
}

type ProofUrls = unknown

/** proof_urls is jsonb: accept string | string[] | {url|front|...}. Return first. */
export function firstProofUrl(proof: ProofUrls): string | null {
  if (!proof) return null
  if (typeof proof === 'string') return proof || null
  if (Array.isArray(proof)) {
    const s = proof.find((u) => typeof u === 'string' && u)
    return (s as string) ?? null
  }
  if (typeof proof === 'object') {
    const o = proof as Record<string, unknown>
    for (const k of ['url', 'front', 'proofUrl', 'pdf']) {
      if (typeof o[k] === 'string' && o[k]) return o[k] as string
    }
  }
  return null
}

interface OrderRow {
  id: string
  status: string
  submitted_at?: string | null
  created_at?: string | null
  proof_urls?: unknown
  proof_approved_at?: string | null
  payment_status?: string | null
  amount_authorized?: number | null
  amount_captured?: number | null
  total_cost?: number | null
  record_count?: number | null
  mail_class?: string | null
  postage_type?: string | null
}

/**
 * Derive the customer-facing step from the normalized state. order_status drives
 * fulfillment (submitted→processing→shipped→completed); the proof gate
 * (proof_urls / proof_approved_at) refines the pre-production phase.
 */
export function deriveDisplayStatus(row: OrderRow): string {
  const st = row.status
  // A successful release can leave the order submitted or mark it failed, even before a proof exists.
  if ((st === 'submitted' || st === 'failed') && row.payment_status === 'canceled') {
    return row.proof_approved_at || (row.amount_captured ?? 0) !== 0 ? 'failed' : 'cancelled'
  }
  if (st === 'submitted' && row.payment_status === 'failed') return 'failed'
  if (st === 'failed' || st === 'cancelled' || st === 'rejected') return st
  if (st === 'completed') return 'completed'
  if (st === 'shipped') return 'shipped'
  if (st === 'processing') return 'processing'
  if (st === 'draft') {
    return row.submitted_at || row.proof_approved_at || firstProofUrl(row.proof_urls) ||
      (row.amount_captured ?? 0) !== 0 || (row.amount_authorized ?? 0) !== 0 ||
      (row.payment_status && row.payment_status !== 'pending') ? 'review' : 'draft'
  }
  if (st !== 'submitted') return 'review'
  if (row.proof_approved_at) return 'proof_approved'
  if (firstProofUrl(row.proof_urls)) return 'proof_ready'
  return 'submitted'
}

const reviewReasons: Record<MailingReview, string> = {
  excluded: 'At least one recipient is excluded from this mailing.',
  unverified: 'We could not verify the recipients for this mailing.',
  sender: 'We could not verify the original sender and return address for this mailing.',
  production: 'We need to check this mailing before it can proceed.',
}

export function orderRecoveryMessage(order: OrderSummary): string {
  const contact = 'Contact support@yellowlettershop.com with your order number before placing another order.'
  if (order.mailingReview) {
    const reason = reviewReasons[order.mailingReview] ?? reviewReasons.production
    return reason + ' Do not pay again or place a replacement order. Contact support@yellowlettershop.com with your order number.'
  }
  if (order.displayStatus === 'cancelled' && order.paymentStatus === 'canceled' &&
      !order.proofApprovedAt && (order.amountCaptured ?? 0) === 0) {
    return 'This order was cancelled. ' + contact
  }
  if (order.displayStatus === 'draft') return 'This draft has no recorded submission.'
  if (order.displayStatus === 'rejected') return 'The proof was rejected. ' + contact
  return 'This order needs review. ' + contact
}

/** Flatten a normalized orders row into the list/detail summary. */
export function summarizeOrderRow(row: OrderRow, tracking?: DispatchTracking): OrderSummary {
  const displayStatus = deriveDisplayStatus(row)
  return {
    id: row.id,
    status: displayStatus === 'review' ? 'review' : row.status,
    displayStatus,
    submittedAt: row.submitted_at ?? row.created_at ?? null,
    proofUrl: firstProofUrl(row.proof_urls),
    proofApprovedAt: row.proof_approved_at ?? null,
    paymentStatus: row.payment_status ?? null,
    amountAuthorized: typeof row.amount_authorized === 'number' ? row.amount_authorized : null,
    amountCaptured: typeof row.amount_captured === 'number' ? row.amount_captured : null,
    total: typeof row.total_cost === 'number' ? row.total_cost : 0,
    ...(row.total_cost == null && { totalUnavailable:true as const }),
    recordCount: typeof row.record_count === 'number' ? row.record_count : 0,
    mailClass: row.mail_class ?? null,
    postageType: row.postage_type ?? null,
    trackingNumber: tracking?.tracking_number ?? null,
    trackingCarrier: tracking?.tracking_carrier ?? null,
  }
}
