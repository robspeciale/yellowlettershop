import { z } from 'zod'

const timestamp = z.string().max(40).datetime({ offset: true }).refine(t => Number.isFinite(Date.parse(t)))
const reviewed = z.object({
  previewId: z.string().uuid(), draftRevision: timestamp, approvedAt: timestamp, expiresAt: timestamp,
  pdfHash: z.string().regex(/^[a-f0-9]{64}$/), amountCents: z.number().safe().int().positive(),
})
const details = z.object({
  amountCents: z.number().safe().int().positive(), review: reviewed,
})

// Never copy a customer approval token to a payment provider. The immutable
// review row identifies the single approval of this PDF, revision and price.
function originalPin(quote: unknown) {
  const parsed = details.safeParse(quote)
  if (!parsed.success) return null
  const { review, amountCents } = parsed.data
  const approved = Date.parse(review.approvedAt)
  const expires = Date.parse(review.expiresAt)
  if (review.amountCents !== amountCents || !(approved >= expires - 1_800_000 &&
      approved < expires)) return null
  return {
    review_draft_revision: review.draftRevision, review_preview_id: review.previewId,
    review_approved_at: review.approvedAt, review_expires_at: review.expiresAt, review_pdf_hash: review.pdfHash,
  }
}
export function checkoutPin(quote: unknown, now = Date.now()) {
  const pin = originalPin(quote)
  return pin && Date.parse(pin.review_approved_at) <= now && now < Date.parse(pin.review_expires_at) ? pin : null
}
const fields = ['review_draft_revision', 'review_preview_id', 'review_approved_at',
  'review_expires_at', 'review_pdf_hash'] as const

// Read the winning row after ON CONFLICT, including the database-generated
// pending ID. An old or partly migrated attempt must not start a hold.
export function matchesCheckoutPin(row: unknown, draft: string, quote: unknown, now = Date.now()) {
  const pin = checkoutPin(quote, now)
  if (!pin || !row || typeof row !== 'object') return false
  const stored = row as Record<string, unknown>
  return stored.pending_draft_id === draft && fields.every(key => stored[key] === pin[key])
}


// A provider receipt can arrive after expiry. Preserve reconciliation of
// legacy evidence, but never let a partial pin or a changed row win a write.
export function receiptFields(attempt: object) {
  const values = attempt as Record<string, unknown>
  if (fields.every(key => values[key] == null)) return {}
  if (fields.some(key => typeof values[key] !== 'string' || !values[key])) throw Error('Incomplete checkout receipt')
  return Object.fromEntries(fields.map(key => [key, values[key]]))
}

// An inserted order can outlive its checkout sample. Require an exact copy
// of any recorded pin, but let legacy links use the independent original
// review and draft checks. Never use this path to reserve a payment.
export function associationPin(row: Record<string, unknown>, draft: string, quote: unknown) {
  if (fields.every(key => row[key] == null)) return {}
  const pin = originalPin(quote)
  if (!pin || row.pending_draft_id !== draft || fields.some(key => row[key] !== pin[key])) return null
  return pin
}