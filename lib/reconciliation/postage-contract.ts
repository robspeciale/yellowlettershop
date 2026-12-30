import { z } from 'zod'

// These are structured training documents. Nothing in a file grants access
// or changes the approved order, price schedule or eligibility decision.
const count = z.number().int().min(1).max(1_000_000)
const cents = z.number().int().min(0).max(1_000_000_000)
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const at = Date.parse(value)
  return Number.isFinite(at) && new Date(at).toISOString().slice(0,10) === value
})
const scope = z.object({
  tenant: z.literal('SIM-YLS'),
  job: z.string().regex(/^SIM-J\d{3}$/),
  order: z.string().regex(/^SIM-O\d{3}$/),
  revision: z.number().int().min(1).max(999),
  mailDate: date,
  ratePeriod: date,
  format: z.enum(['letter_8_5x11','4x6','4.25x6','5x7','6x9','6x11']),
  mailClass: z.enum(['first_class','standard']),
  quantity: count,
}).strict()

const approved = scope.extend({
  eligibility: z.enum(['presort','full_rate','standard','letter_cap','letter_like_presort','unknown']),
  preparedAs: z.enum(['automation','full_rate','unknown']),
  estimatedOn: date,
})
export type ApprovedMailing = z.infer<typeof approved>

const statementId = z.string().regex(/^SIM-S\d{3}$/)
const statement = scope.extend({
  kind: z.literal('statement'), id: statementId,
  preparation: z.enum(['automation','full_rate','unknown']),
  bands: z.array(z.object({
    pieces: count,
    unitTenThousandths: z.number().int().min(1).max(100_000),
  }).strict()).min(1).max(25),
  fullServicePieces: z.number().int().min(0).max(1_000_000),
  discountPerPieceTenThousandths: z.number().int().min(0).max(10_000),
  postageCents: cents,
})
const invoice = scope.extend({
  kind: z.literal('invoice'), id: z.string().regex(/^SIM-I\d{3}$/),
  version: z.number().int().min(1).max(999), final: z.boolean(),
  postageCents: cents, postageCreditCents: cents,
  printCents: cents, handlingCents: cents, otherCents: cents,
})
const receipt = scope.extend({
  kind: z.literal('receipt'), id: z.string().regex(/^SIM-R\d{3}$/),
  statementId, accepted: z.boolean(), totalAdjustedCents: cents, affixedCents: cents,
})

const evidence = z.discriminatedUnion('kind',[statement,invoice,receipt])
export const documents = z.array(evidence).max(300)
export type PostageDocument = z.infer<typeof evidence>
export const postageBatch = z.object({
  orders: z.array(approved).max(100),
  documents,
}).strict().refine(({orders}) =>
  new Set(orders.map(row=>row.job)).size === orders.length &&
  new Set(orders.map(row=>row.order)).size === orders.length,
'Approved mailing references must be unique.')
export type PostageBatch = z.infer<typeof postageBatch>

// Replace the whole batch together. Do not mix evidence from a previous read.
export async function readFictionalFiles(files: File[]): Promise<PostageDocument[]> {
  if (!files.length || files.length>12 || files.some(f=>!f.name.toLowerCase().endsWith('.json')) ||
      files.reduce((sum,f)=>sum+f.size,0)>256*1024) throw Error('Invalid fictional document set')
  const groups = await Promise.all(files.map(async file=>{
    const bytes = await file.arrayBuffer()
    const raw = new TextDecoder('utf-8',{fatal:true}).decode(bytes)
    return documents.min(1).parse(JSON.parse(raw))
  }))
  return documents.parse(groups.flat())
}
