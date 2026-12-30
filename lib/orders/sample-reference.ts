import { z } from 'zod'

const id = z.string().uuid()
const revision = z.string().max(40).datetime({ offset: true }).refine(x => Number.isFinite(Date.parse(x)))
const saved = z.object({ kind: z.literal('records'), listId: id }).strict()
const order = z.object({ kind: z.literal('order'), draftId: id, revision, jobId: id }).strict()
const search = z.string().max(200).default('')

export const sampleQuery = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('lists') }).strict(),
  saved.extend({ search }),
  order.extend({ search }),
])
export type SampleQuery = z.infer<typeof sampleQuery>

// Order row IDs may be arbitrary imported text. Use the position among the
// verified deliverables and a server-computed fingerprint of the exact row.
const fingerprint = z.string().regex(/^[0-9a-f]{64}$/)
export const sampleReference = z.discriminatedUnion('kind', [
  saved.extend({ recordId: id, fingerprint }),
  order.extend({ index: z.number().int().min(0).max(99999), fingerprint }),
])
export type SampleReference = z.infer<typeof sampleReference>

export const sampleChoice = z.object({
  firstName: z.string(), lastName: z.string(), addressLine1: z.string(), addressLine2: z.string(),
  city: z.string(), state: z.string(), zipCode: z.string(), recipient: sampleReference,
}).strict()
export type SampleChoice = z.infer<typeof sampleChoice>

export const sampleResults = z.object({ records: z.array(sampleChoice).max(25) }).strict()
export const sampleLists = z.object({
  lists: z.array(z.object({ id, name: z.string().min(1) }).strict()),
}).strict()
