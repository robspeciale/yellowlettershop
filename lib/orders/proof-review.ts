import type { OrderSummary } from './order-summary'

// A partial approval cannot be treated as an unused payment hold.
export function consistentProofDecision(owner: string, order: {
  proof_approved_by?: unknown
  proof_approved_at?: unknown
}) {
  const approved = order.proof_approved_at
  if (approved == null) return order.proof_approved_by == null
  return order.proof_approved_by === owner && typeof approved === 'string' && Date.parse(approved) <= Date.now()
}

/** The owner API already subtracts the review window. Never subtract it again. */
export function proofReview(order: OrderSummary, now = Date.now()) {
  const value = order.proofApprovalDeadline
  const timestamp = typeof value === 'string' ? Date.parse(value) : NaN
  const deadline = Number.isFinite(timestamp) && new Date(timestamp).toISOString() === value ? timestamp : null
  const submitted = order.status === 'submitted'
  const captured = order.paymentStatus === 'captured' || (order.amountCaptured ?? 0) > 0
  const held = submitted && order.paymentStatus === 'authorized' && !captured
  const approved = order.displayStatus === 'proof_approved' && !!order.proofApprovedAt
  const ready = order.displayStatus === 'proof_ready' && !order.proofApprovedAt
  const revision = !!order.proofRevision && /^[a-f0-9]{64}$/.test(order.proofRevision)
  const paused = !!order.paymentReview
  const releasePending = order.paymentReview === 'release_pending'
  const allowRetry = !order.mailingReview && !paused && held && order.displayStatus === 'submitted' && !order.proofApprovedAt
  return {
    deadline,
    canRestore: held && !order.proofApprovedAt && order.paymentReview === 'restore_link',
    canRetryProof: allowRetry && (deadline === null || now < deadline),
    captured,
    held,
    canRelease: held && !order.proofApprovedAt && (releasePending || (!paused && (order.mailingReview
      ? order.canReleaseMailingHold === true : ready || order.displayStatus === 'submitted'))),
    canApprove: !paused && !order.mailingReview && held && (ready || approved) && revision && deadline !== null && now < deadline,
    canReconcile: !paused && !order.mailingReview && submitted && approved && revision &&
      (order.paymentStatus === 'captured' || (held && deadline !== null && now >= deadline)),
  }
}
