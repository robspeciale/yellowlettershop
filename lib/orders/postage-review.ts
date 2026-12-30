// Private server-side planning with fictional lists. No customer quote or supplier calls.
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { groupPostage, type PostageAuthority, type PostageList } from './postage-distribution'
import { estimatePostage, formatFor, postageOptionsSchema, type PostageOptions } from './postage-estimate'
import { determinePresort, presortReview, type PresortEvidence } from './postage-presort'

// Older callers can request a specific scenario. They cannot establish qualification.
const selection=postageOptionsSchema.partial({eligibility:true}).extend({
  job:z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/).optional(),
}).strict()

export function reviewPostage(
  authority:PostageAuthority, list:PostageList, options:z.infer<typeof selection>,
  evidence:readonly PresortEvidence[]=[],
) {
  const distribution=groupPostage(authority,list)
  if (distribution.status==='denied') return distribution
  const parsed=selection.safeParse(options)
  if (!parsed.success) {
    return {status:'held' as const,reason:'invalid-options',distribution,presort:presortReview('invalid-options')}
  }
  const presort=determinePresort(authority,list,distribution,parsed.data,evidence)
  const hold=(reason:string)=>({status:'held' as const,reason,distribution,presort})
  if (distribution.status==='hold') return hold('reconcile-pieces')

  const {job,eligibility:requested,...product}=parsed.data
  const format=formatFor(product.format)
  if (!format) return hold('unsupported-format')
  const letter=format==='letter_folded' || format==='letter_8_5x11'
  const standard=product.mailClass==='standard'
  const specific=requested!==undefined && requested!=='unknown'
  // Retain strict holds for explicit requests that cannot be fulfilled.
  if (specific && requested!=='full_rate' && requested!=='letter_cap' && requested!==presort.service) {
    const requestedRate=estimatePostage(distribution.grouped,{...product,eligibility:requested})
    return hold(requestedRate.status==='held'?requestedRate.reason:'verify-eligibility')
  }
  if (standard && presort.status!=='eligible') return hold(presort.reasons[0])
  const eligibility:PostageOptions['eligibility']=specific ? requested :
    presort.service ?? (letter?'letter_cap':presort.status==='review'?'unknown':'full_rate')
  const estimate=estimatePostage(distribution.grouped,{...product,eligibility})
  if (estimate.status==='held') return hold(estimate.reason)
  const reviewId=createHash('sha256').update(JSON.stringify([
    distribution.fingerprint,job,presort,estimate,
  ])).digest('hex')
  return {status:'estimate' as const,reviewId,distribution,presort,estimate}
}
