const REVIEW_WINDOW_MS = 4 * 60 * 60 * 1000

// Order metadata is written from the verified provider timestamp in UTC.
// Never infer a deadline from order age, link expiry or a browser clock.
export function proofDeadline(captureBefore: unknown): string | null {
  if (typeof captureBefore !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?(?:Z|\+00:00)$/.test(captureBefore)) {
    return null
  }
  const expiry = Date.parse(captureBefore)
  if (!Number.isFinite(expiry) || expiry <= REVIEW_WINDOW_MS ||
      new Date(expiry).toISOString().slice(0, 19) !== captureBefore.slice(0, 19)) return null
  return new Date(expiry - REVIEW_WINDOW_MS).toISOString()
}

export function beforeProofDeadline(captureBefore: unknown, now = Date.now()): boolean {
  const cutoff = proofDeadline(captureBefore)
  return !!cutoff && Number.isFinite(now) && now < Date.parse(cutoff)
}
