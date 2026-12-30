import { z } from 'zod'
import { MAX_ROWS } from './accuzip-intake'

export const validationLifetime = 86_400_000
// The job table uses random UUIDs and intake uses deterministic v5 IDs.
export const validationId = z.string().uuid().regex(/^[\da-f]{8}-[\da-f]{4}-[45][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i)
export const count = z.number().int().nonnegative().max(MAX_ROWS)
const instant = z.string().max(40).datetime({ offset: true }).refine(x => Number.isFinite(Date.parse(x)))
export const validationSummary = z.object({
  jobId: validationId,
  status: z.literal('completed'),
  validationMode: z.enum(['live', 'skipped_dev']),
  totalRecords: count.positive(),
  deliverableRecords: count,
  undeliverableRecords: count,
  validatedAt: instant,
  reused: z.boolean(),
}).strict().refine(r => r.totalRecords === r.deliverableRecords + r.undeliverableRecords &&
  (r.validationMode === 'live' || (!r.reused && r.undeliverableRecords === 0)))
export type ValidationSummary = z.infer<typeof validationSummary>

export function currentValidation(receipt: ValidationSummary, now = Date.now()) {
  const age = now - Date.parse(receipt.validatedAt)
  return age >= 0 && age < validationLifetime
}

// Only addresses actually withheld from the mailing belong in the panel.
// The original row position helps identify repeated street names.
export const issueAddress = z.object({
  id: z.string().min(1),
  position: count.positive(),
  is_deliverable: z.literal(false),
  validation_errors: z.tuple([z.literal('Review the address before mailing.')]),
  address_line_1: z.string(), address_line_2: z.string(), city: z.string(),
  state: z.string(), zip: z.string(),
}).strict()

export const issuePageSize = 20
export const issuePage = z.number().int().positive().max(Math.ceil(MAX_ROWS / issuePageSize))

export const issueReport = z.object({
  page: issuePage,
  orderId: validationId,
  receipt: validationSummary,
  records: z.array(issueAddress).max(issuePageSize),
}).strict().refine(({ orderId, receipt, records, page }) => {
  const prior = (page - 1) * issuePageSize
  const count = receipt.undeliverableRecords
  return orderId === receipt.jobId && (page === 1 || prior < count) &&
    Math.min(count - prior, issuePageSize) === records.length &&
    new Set(records.map(row => row.id.toLowerCase())).size === records.length &&
    records.every((r, i) => r.position > prior + i && r.position <= receipt.totalRecords - (count - prior - i - 1) &&
      (!i || records[i - 1].position < r.position))
})
export type IssueReport = z.infer<typeof issueReport>
