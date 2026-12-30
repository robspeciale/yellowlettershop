import { z } from 'zod'
import type { groupPostage, PostageAuthority, PostageList } from './postage-distribution'
import { formatFor, type PostageOptions } from './postage-estimate'

const id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/)
const instant = z.number().int().positive().safe().max(8_640_000_000_000_000)
const record = z.object({
  tenant:id, order:id, revision:id, job:id, reference:id,
  format:id, mailClass:z.enum(['standard','first_class']),
  service:z.enum(['standard','presort','letter_like_presort']),
  fingerprint:z.string().regex(/^[a-f0-9]{64}$/), quantity:z.number().int().positive().safe(),
  checkedAt:instant, validUntil:instant, outcome:z.enum(['qualified','declined']),
}).strict()
type RecordData = z.infer<typeof record>
export type PresortEvidence = Readonly<{reference:string}>

// Fixture issuer only. A caller's JSON, copy of a reference or requested price
// cannot stand in for a record held by the independent local simulation.
const records = new WeakMap<PresortEvidence,Readonly<RecordData>>()
export function simulatePresortEvidence(input:RecordData):PresortEvidence {
  if (process.env.NODE_ENV==='production') throw Error('Local fixtures only')
  const data=Object.freeze(record.parse(input))
  const token=Object.freeze({reference:data.reference})
  records.set(token,data)
  return token
}

export type PresortDecision = {
  status:'eligible'|'ineligible'|'review'
  reasons:string[]
  sources:string[]
  service:RecordData['service']|null
  reference:string|null
}
type Distribution = Exclude<ReturnType<typeof groupPostage>,{status:'denied'}>
type Selection = Pick<PostageOptions,'format'|'mailClass'> & {job?:string}
const listSource='Approved fictional mailing and validated ZIP+4 distribution'
const rates='Redstone corrected postcard schedule, 2026-12-21'
const source='Independent fictional job qualification'

export function presortReview(...reasons:string[]):PresortDecision {
  return {status:'review',reasons,sources:[listSource],service:null,reference:null}
}

// Recompute on the server after access and final-list validation. ZIP density
// never substitutes for the specific job's independent preparation decision.
export function determinePresort(
  authority:PostageAuthority, list:PostageList, distribution:Distribution,
  selection:Selection, evidence:readonly PresortEvidence[],
):PresortDecision {
  if (distribution.status!=='ready') return presortReview('reconcile-pieces',...distribution.issues)
  const format=formatFor(selection.format)
  if (!format) return presortReview('unsupported-format')
  if (format==='letter_folded' || format==='letter_8_5x11') {
    return {...presortReview('confirm-letter-qualification-rules'),sources:[listSource,'Rob’s letter budget caps only']}
  }
  const oversized=format==='postcard_6x11'
  const standard=selection.mailClass==='standard'
  const sources=[listSource,rates]
  const review=(reason:string):PresortDecision=>({...presortReview(reason),sources})
  if (oversized && standard) return review('confirm-6x11-standard')
  const service=standard?'standard':oversized?'letter_like_presort':'presort'
  const below=!oversized && distribution.grouped<(standard?200:500)
  const minimum=standard?'standard-below-200':'presort-below-500'
  const decline=(reason:string):PresortDecision=>({
    status:'ineligible',reasons:[reason],sources,service:null,reference:null,
  })
  if (!Array.isArray(evidence) || evidence.length>32) return review('invalid-evidence')
  if (!evidence.length) {
    if (below) return decline(minimum)
    if (!selection.job) return review('missing-job')
    return review(oversized?'verify-6x11-letter-like-qualification':'missing-independent-qualification')
  }
  if (!selection.job) return review('missing-job')
  sources.push(source)
  const selected=new Set(list.rows.flatMap(r=>r.kind==='piece' && r.decision==='mail'?[r.recordId]:[]))
  const lastValidation=list.results.reduce((last,r)=>selected.has(r.recordId)?Math.max(last,r.validatedAt):last,0)
  let decision:RecordData|undefined
  for (const token of evidence) {
    const receipt=records.get(token)
    if (!receipt) return review('unverified-qualification')
    if (receipt.tenant!==authority.tenant || receipt.order!==authority.order || receipt.job!==selection.job ||
        receipt.revision!==authority.revision || receipt.format!==format || receipt.mailClass!==selection.mailClass ||
        receipt.service!==service || receipt.quantity!==distribution.grouped ||
        receipt.fingerprint!==distribution.fingerprint) return review('qualification-mismatch')
    if (receipt.checkedAt<lastValidation || receipt.checkedAt>authority.now || receipt.validUntil<=authority.mailAt) {
      return review('stale-qualification')
    }
    // No authority to select the latest of two different records.
    if (decision && JSON.stringify(decision)!==JSON.stringify(receipt)) return review('conflicting-qualification')
    decision=receipt
  }
  if (!decision) return review('missing-independent-qualification')
  if (below && decision.outcome==='qualified') return review('conflicting-qualification')
  if (decision.outcome==='declined') return {...decline('qualification-declined'),reference:decision.reference}
  return {status:'eligible',reasons:['verified-job-qualification'],sources,service,reference:decision.reference}
}
