// Offline rehearsal only. No API, storage, decision, payment or dispatch authority.
import 'server-only'
import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { matchRecipientSelection } from '@/lib/orders/recipient-check'
import type { ValidationJobRow } from '@/lib/orders/validation-job'
import { readRecipientFile } from './recipient-file'
import { buildRedstoneCsv } from './redstone-core'
import { recipientCellsSupported } from './dispatch-core'
import { renderFictionalPiece, type PieceArtwork, type PieceFiles } from './personalized-artwork'

type Row = Record<string,unknown>
const digest = (value:string | Uint8Array) => createHash('sha256').update(value).digest('hex')
const uuid = z.string().uuid()
const sha = z.string().regex(/^[a-f0-9]{64}$/)
const scope = z.object({
  mode:z.literal('fictional'), tenantId:uuid, ownerId:uuid, orderId:uuid, jobId:uuid,
  quoteRevision:sha, listRevision:sha, productRevision:z.string().trim().min(1),
  recordCount:z.number().int().positive().safe(),
}).strict()

// The caller supplies the server-approved snapshot and separately loaded final
// validation job. A proof delivery is never a source for either of them.
export type MailingSource = {
  identity:z.infer<typeof scope>
  artwork:PieceArtwork
  fulfillmentRecipients:Row[]
  job:ValidationJobRow & {records_data:Row[]}
}
export type PieceOutput = PieceFiles & { ref:string; rowNumber:number }
export type MailingOutput = { revision:string; csv:string; pieces:PieceOutput[] }
const file = z.instanceof(Uint8Array).refine(bytes=>bytes.byteLength>0 && bytes.byteLength<=10*1024*1024)
const output = z.object({
  revision:sha, csv:z.string(),
  pieces:z.array(z.object({
    ref:sha,rowNumber:z.number().int().positive(),pdf:file,envelope:file.optional(),
  }).strict()).min(1),
}).strict()
type Reason = 'approval' | 'recipients' | 'artwork' | 'stale' | 'incomplete' |
  'duplicate' | 'unexpected' | 'wrong-row' | 'wrong-file' | 'mailing-list'
const hold = (reason:Reason) => ({status:'held' as const,reason,release:false as const})

// Serialize the same JSON data identically after database key reordering.
function revision(value:unknown) {
  return digest(JSON.stringify(value, (_, item) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(Object.keys(item).sort().map(k=>[k,item[k]])) : item))
}

function selection(source:MailingSource) {
  const parsed = scope.safeParse(source.identity)
  if (!parsed.success) return null
  const identity = parsed.data
  const { artwork, fulfillmentRecipients:rows, job } = source
  if (artwork.contactCard.contactCardData.userId !== identity.ownerId ||
      job.id !== identity.jobId || job.column_mapping?.validationMode !== 'fictional') return null
  if (rows.length !== identity.recordCount || !matchRecipientSelection(job,identity.ownerId,rows) ||
      !recipientCellsSupported(rows)) return null
  const csv = buildRedstoneCsv(rows)
  if (digest(csv)!==identity.listRevision) return null
  const key = revision({identity,artwork,rows})
  const pieces = rows.map((row,index)=>({
    ref:revision([key,index+1,row.id]), rowNumber:index+1, row,
  }))
  return {key,csv,pieces}
}

function fileDigest(files:PieceFiles) {
  return {pdf:digest(files.pdf),envelope:files.envelope ? digest(files.envelope) : null}
}

type Pinned = NonNullable<ReturnType<typeof selection>>
type Evidence = ReturnType<typeof fileDigest> & {rowNumber:number}

// Match by opaque reference, never by array position, file name, ZIP or total.
function inspect(plan:Pinned, expected:ReadonlyMap<string,Evidence>, incoming:unknown) {
  const parsed = output.safeParse(incoming)
  if (!parsed.success) return hold('incomplete')
  const {revision:actual,csv,pieces} = parsed.data
  if (actual!==plan.key) return hold('stale')
  if (csv!==plan.csv) return hold('mailing-list')
  const seen = new Set<string>()
  const matched = new Map<string,Evidence>()
  for (const piece of pieces) {
    if (seen.has(piece.ref)) return hold('duplicate')
    seen.add(piece.ref)
    const reference = expected.get(piece.ref)
    if (!reference) return hold('unexpected')
    if (piece.rowNumber!==reference.rowNumber) return hold('wrong-row')
    const evidence = {rowNumber:piece.rowNumber,...fileDigest(piece)}
    if (!isDeepStrictEqual(evidence,reference)) return hold('wrong-file')
    matched.set(piece.ref,evidence)
  }
  if (matched.size!==expected.size) return hold('incomplete')
  const manifest = plan.pieces.map(({ref})=>[ref,matched.get(ref)])
  return {status:'matched' as const, count:matched.size, manifestSha256:revision(manifest), release:false as const}
}

export async function pinPersonalizedMailing(input:MailingSource) {
  let source:MailingSource, plan:ReturnType<typeof selection>
  try {
    source = structuredClone(input)
    plan = selection(source)
  } catch { return hold('approval') }
  if (!plan) return hold('recipients')
  const pinned = plan
  const addressRows = readRecipientFile('redstone',source.fulfillmentRecipients,pinned.csv)
  if (!addressRows) return hold('mailing-list')
  const expected = new Map<string,Evidence>()
  try {
    // Resolve literal fields and the address from the approved rows BEFORE
    // seeing any output. Pin only hashes, not a second set of rendered PDFs.
    for (const {ref,row,rowNumber} of pinned.pieces) {
      const files = await renderFictionalPiece(source.artwork,row,ref)
      expected.set(ref,{rowNumber,...fileDigest(files)})
    }
  } catch { return hold('artwork') }

  return {
    status:'ready' as const, release:false as const,
    // Simulate the actual designer substitution and printer's separate CSV merge.
    async render():Promise<MailingOutput> {
      const pieces:PieceOutput[] = []
      for (const {ref,row,rowNumber} of pinned.pieces) {
        const files = await renderFictionalPiece(source.artwork,row,ref,addressRows[rowNumber-1])
        pieces.push({ref,rowNumber,...files})
      }
      return {revision:pinned.key, csv:pinned.csv, pieces}
    },
    verify(current:MailingSource, delivery:unknown) {
      // Always recheck the selection. A past result grants no reusable permission.
      try {
        if (selection(current)?.key !== pinned.key) return hold('stale')
        return inspect(pinned,expected,delivery)
      } catch { return hold('incomplete') }
    },
  }
}
