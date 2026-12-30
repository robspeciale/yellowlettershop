import { z } from 'zod'
import type { ProofComparison } from './proof-comparison'
import type { PilotValidationEvent, PilotValidationSummary } from '@/lib/orders/pilot-validation'

export const scenarioNames = ['small','threshold','revised','normal','large','maximum','extra','reuse','lost','receipt','loss'] as const
export type Scenario = typeof scenarioNames[number]
export const scenarioTitles:Record<Scenario,string> = {
  small:'A · 198 addresses', threshold:'B · 199 addresses', revised:'B · Revised list, 200 addresses',
  normal:'C · 250 addresses', large:'D · 999 addresses', maximum:'E · 1,000 addresses',
  extra:'F · 250 addresses', reuse:'G · Reuse one verified result', lost:'H · Unknown receipt, 250 addresses',
  receipt:'H · Match the original receipt', loss:'I · Four addresses, one eligible',
}

export const rulesSchema = z.object({
  maxSpecks:z.number().int().min(0).max(8),
  maxChannelDelta:z.number().int().min(0).max(2),
  recommendMinor:z.boolean(), adminEditing:z.boolean(), showReminders:z.boolean(), previewEmail:z.boolean(),
}).strict()
export type Rules = z.infer<typeof rulesSchema>
const note = z.string().trim().min(1).max(600)
const sha = z.string().regex(/^[0-9a-f]{64}$/)
const target = { job:z.string().regex(/^YLS-\d{4}$/), revision:z.number().int().min(0), proof:sha.nullable() }
export const actionSchema = z.discriminatedUnion('type',[
  z.object({ type:z.literal('rules'), rules:rulesSchema, reason:note }).strict(),
  z.object({ type:z.literal('pause'), reason:note }).strict(),
  z.object({ type:z.literal('resume'), reason:note }).strict(),
  z.object({ type:z.literal('hold'), ...target, reason:note }).strict(),
  z.object({ type:z.literal('clearHold'), ...target, reason:note }).strict(),
  z.object({ type:z.literal('review'), ...target, reason:note }).strict(),
  z.object({ type:z.literal('edit'), ...target, draft:z.string().trim().min(1).max(5000), changesContent:z.boolean() }).strict(),
  z.object({ type:z.literal('request'), ...target, draftHash:sha, reason:note }).strict(),
  z.object({ type:z.literal('reconcile'), ...target, reason:note }).strict(),
  z.object({ type:z.literal('acknowledge'), ...target, reason:note }).strict(),
  z.object({ type:z.literal('escalate'), ...target, reason:note }).strict(),
  z.object({ type:z.literal('note'), ...target, reason:note }).strict(),
  z.object({ type:z.literal('simulateValidation'), scenario:z.enum(scenarioNames) }).strict(),
  z.object({ type:z.literal('receive'), ...target }).strict(),
  z.object({ type:z.literal('compare'), ...target }).strict(),
])
export const commandSchema=z.object({
  evidence:sha, version:z.number().int().nonnegative(), action:actionSchema,
}).strict()
export type Action=z.infer<typeof actionSchema>
export type Command=z.infer<typeof commandSchema>
export type Reviewer = { role:'admin'|'super_admin'|'backup'; actor:string }
export type Variant = 'match'|'minor'|'noise'|'zip'|'offer'|'failed'
export type Evidence = {
  original:string[]; expected:string[]
  variants:Record<Variant,{pages:string[];comparison:ProofComparison}>
}
export type Revision = {
  variant:Variant; comparison:ProofComparison; originalGrade:ProofComparison['grade']
  draft:string; draftHash:string; receivedAt:string; rulesVersion:number
  resolved:number; remaining:number; introduced:number
}
export type Case = {
  id:string; label:string; jobId:string; revisions:Revision[]; dueAt:string
  status:'waiting'|'comparing'|'ready'|'correction'|'edited'|'revised'|'failed'|'reviewed'|'uncertain'
  hold?:string; newApproval?:boolean; incidentAt?:string; acknowledgedAt?:string; escalatedAt?:string
  eligibility:'verified'|'payment'|'cancelled'|'unmatched'
}
export type AuditEntry = {
  at:string; actor:string; summary:string; job?:string; revision?:number
  details?:string; version:number; rulesVersion:number
}
export type ShadowState = {
  cases:Case[]; rules:Rules; paused:boolean; version:number; rulesVersion:number
  events:AuditEntry[]; evidence:string; validation?:PilotValidationEvent[]
}
export type ShadowView = ShadowState & { role:Reviewer['role']; images:Record<Variant|'original'|'expected',string[]>
  budget:PilotValidationSummary }
export type ShadowTarget = { job:string; revision:number; proof:string|null }
export function currentTarget(item:Case):ShadowTarget {
  return { job:item.id,revision:item.revisions.length,proof:item.revisions.at(-1)?.comparison.proofSha256 ?? null }
}

export function incidentReminder(item:Case, now:number) {
  if (!item.incidentAt) return null
  if (item.escalatedAt) return 'Escalation recorded · No message sent'
  const elapsed=Math.floor((now-Date.parse(item.incidentAt))/60000)
  if (elapsed>=30) return 'Escalation due · Rob and Kim'
  if (item.acknowledgedAt) return 'Acknowledged · Escalate in '+(30-elapsed)+' min if unresolved'
  return elapsed>=15?'Acknowledgment overdue · Kim to cover · Escalate in '+(30-elapsed)+' min':
    'Acknowledge in '+(15-elapsed)+' min'
}

export function reviewBlock(item:Case, state:Pick<ShadowState,'rules'|'paused'>) {
  if (item.newApproval) return 'New customer approval required'
  if (item.hold) return 'On hold'
  if (item.eligibility==='payment') return 'Capture unconfirmed'
  if (item.eligibility==='cancelled') return 'Order canceled'
  if (item.eligibility==='unmatched') return 'Job unverified'
  if (item.status!=='ready') return 'No eligible revision'
  if (state.paused) return 'Recommendations paused'
  const grade=item.revisions.at(-1)?.comparison.grade
  if (grade!=='A' && grade!=='B') return 'Review required'
  return null
}

export function recommendation(item:Case, state:Pick<ShadowState,'rules'|'paused'>) {
  if (item.hold || item.newApproval || item.eligibility!=='verified') return reviewBlock(item,state)!
  switch (item.status) {
    case 'correction': return 'Request corrections'
    case 'edited': return 'Draft needs review'
    case 'revised': return 'Awaiting revision'
    case 'uncertain': return 'Verify receipt'
    case 'failed': return 'Comparison failed'
    case 'waiting': return 'Awaiting proof'
    case 'comparing': return 'Awaiting comparison'
    case 'reviewed': return 'Review recorded'
    case 'ready': return reviewBlock(item,state) ??
      (item.revisions.at(-1)?.comparison.grade==='B' && !state.rules.recommendMinor ? 'Manual review' : 'Recommend acceptance')
  }
}
