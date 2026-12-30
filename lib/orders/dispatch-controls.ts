export type DispatchState = {
  id: string
  status: string
  dispatched_at?: string
  shipped_at?: string | null
  delivered_at?: string | null
  package: {
    recordCount?: number
    productionVerified?: boolean
    proofOnly?: boolean
    safeToRetry?: boolean
    shipmentNotice?: string
    retryStage?: string
    reviewHold?: string
  } | null
}

export function canRetryDispatch(packageInfo: unknown): boolean {
  if (!packageInfo || typeof packageInfo !== 'object') return false
  const info = packageInfo as Record<string, unknown>
  return info.safeToRetry === true && info.retryStage === 'file_staging' && info.reviewHold == null
}

// Submission availability governs new work only. A stored status or tracking
// number cannot verify production release for the current printer attempt.
function verifiedAttempt(dispatch: DispatchState) {
  const info = dispatch.package
  return typeof dispatch.id === 'string' && !!dispatch.id.trim() && info?.productionVerified === true &&
    !info.proofOnly && info.reviewHold == null && !info.safeToRetry && info.retryStage == null &&
    ['accepted', 'in_production', 'shipped', 'delivered'].includes(dispatch.status)
}

// The server withholds dates during a partial update or a tracking mismatch.
// Keep a pending repair available without labeling it mailed or delivered.
function hasShipmentDates(dispatch: DispatchState) {
  const issued = Date.parse(dispatch.dispatched_at ?? '')
  const shipped = Date.parse(dispatch.shipped_at ?? '')
  if (!(issued <= shipped)) return false
  return dispatch.status === 'delivered'
    ? shipped <= Date.parse(dispatch.delivered_at ?? '')
    : dispatch.delivered_at == null
}

export function dispatchControls(dispatch: DispatchState | null, orderStatus: string | null, submissionEnabled = false) {
  if (!orderStatus) return 'review'
  if (dispatch === null) {
    if (orderStatus !== 'processing') return 'unavailable'
    return submissionEnabled === true ? 'new' : 'disabled'
  }
  if (typeof dispatch?.id !== 'string' || !dispatch.id.trim()) return 'review'
  if (dispatch.package?.proofOnly) return 'proof-only'
  if (dispatch.status === 'failed') {
    if (orderStatus !== 'processing' || !canRetryDispatch(dispatch.package) ||
      dispatch.package?.productionVerified || dispatch.package?.shipmentNotice != null) return 'review'
    return submissionEnabled === true ? 'retry' : 'disabled'
  }
  if (!verifiedAttempt(dispatch)) return 'review'
  const notice = dispatch.package?.shipmentNotice
  if (dispatch.status === 'shipped') {
    if (notice === 'pending' && ['processing', 'shipped'].includes(orderStatus)) return 'resume-shipped'
    return notice === 'sent' && orderStatus === 'shipped' && hasShipmentDates(dispatch) ? 'normal' : 'review'
  }
  if (dispatch.status === 'delivered') {
    if (notice !== 'sent') return 'review'
    if (orderStatus === 'shipped') return 'resume-delivered'
    return orderStatus === 'completed' && hasShipmentDates(dispatch) ? 'normal' : 'review'
  }
  return orderStatus === 'processing' && notice == null ? 'normal' : 'review'
}

export function dispatchTransition(dispatch: DispatchState, status: string, number: string, carrier: string) {
  if (!verifiedAttempt(dispatch)) return null
  const notice = dispatch.package?.shipmentNotice
  const allowed = (dispatch.status === 'accepted' && status === 'in_production' && notice == null) ||
    (dispatch.status === 'in_production' && status === 'shipped' && notice == null) ||
    (dispatch.status === 'shipped' && status === 'shipped' && notice === 'pending') ||
    (['shipped', 'delivered'].includes(dispatch.status) && status === 'delivered' && notice === 'sent')
  if (!allowed) return null
  const change = { dispatchId: dispatch.id, status }
  if (status !== 'shipped' || dispatch.status === 'shipped') return change
  return { ...change, trackingNumber: number.trim() || undefined, trackingCarrier: carrier.trim() || undefined }
}
