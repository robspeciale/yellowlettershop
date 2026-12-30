import { z } from 'zod'

// Internal, fictional selections only. The fee belongs to the customer order,
// never to a postal statement, a combined print order or a payment instruction.
const pieces = z.number().int().min(1).max(1_000_000)
const spec = z.string().trim().min(1).max(64)
export const batchSelection = z.object({
  quantity: pieces,
  format: z.enum(['letter','4x6','5x7','6x9','6x11']),
  mailClass: z.enum(['standard','first_class']),
  stock: spec,
  finishing: spec,
  method: z.enum(['indicia','stamp','forever']),
  // Shared processing is allowed only when reporting remains private per order.
  tracking: z.enum(['none','shared','isolated']),
  service: z.enum(['economy','guaranteed']).nullable(),
}).strict()

const policySchema = z.object({
  threshold: pieces,
  feeCents: z.number().int().min(0).max(1_000_000),
  economyDays: z.number().int().min(1).max(30),
  standardTarget: pieces,
  firstClassTarget: pieces,
  batchStandard: z.boolean(),
  batchFirstClass: z.boolean(),
  allowStamped: z.boolean(),
  allowSharedTracking: z.boolean(),
}).strict()

export type BatchSelection = z.infer<typeof batchSelection>
export type BatchPolicy = z.infer<typeof policySchema>
export const defaultBatchPolicy: BatchPolicy = Object.freeze({
  threshold:250, feeCents:5000, economyDays:7, standardTarget:200, firstClassTarget:500,
  batchStandard:true, batchFirstClass:true, allowStamped:true, allowSharedTracking:true,
})

// Authority comes separately from the simulated staff session. Never deserialize
// the actor from a customer's request or treat a local proposal as live settings.
export function changeBatchPolicy(actor:{role:string; verified:boolean}, proposed:unknown):BatchPolicy|null {
  if (actor?.verified!==true || !['admin','super_admin'].includes(actor.role)) return null
  const parsed = policySchema.safeParse(proposed)
  return parsed.success ? Object.freeze(parsed.data) : null
}

type Service = 'economy'|'guaranteed'|'regular'|'individual'|'choose'
export type BatchQuote = {
  eligible:boolean
  service:Service
  feeCents:number|null
  reason:string
  timing:string
  exclusions:string[]
  blockedReason:string|null
  signature:string
}

export function quoteBatch(input:BatchSelection, rules=defaultBatchPolicy):BatchQuote {
  const selection = batchSelection.parse(input)
  const policy = policySchema.parse(rules)
  const {quantity,method,tracking,mailClass} = selection
  const exclusions:string[] = []
  if (method==='forever') exclusions.push('Forever stamps')
  if (tracking==='isolated') exclusions.push('Isolated YLS Mail Tracking')
  if (method==='stamp' && !policy.allowStamped) exclusions.push('Stamp restrictions')
  if (tracking==='shared' && !policy.allowSharedTracking) exclusions.push('Tracking restrictions')
  if (mailClass==='standard' ? !policy.batchStandard : !policy.batchFirstClass) {
    exclusions.push(mailClass==='standard' ? 'Standard batching disabled' : 'First Class batching disabled')
  }
  const blockedReason = method==='forever' && mailClass!=='first_class'
    ? 'Forever stamps require First Class. Review your mail class before continuing.' : null
  const eligible = exclusions.length===0
  const small = quantity<policy.threshold
  const service:Service = !eligible ? 'individual' : !small ? 'regular' : selection.service??'choose'
  const feeCents = service==='choose' ? null :
    small && (service==='individual' || service==='guaranteed') ? policy.feeCents : 0
  const fee = '$'+(policy.feeCents/100).toFixed(2).replace(/\.00$/,'')
  const feeRule = policy.feeCents===0 ? 'No small-order fee applies.' :
    'A '+fee+' small-order fee applies to orders under '+policy.threshold+' pieces.'
  const reason = !small ? 'No small-order fee applies at '+policy.threshold+' pieces or more.'
    : service==='individual' ? 'Your selected options require individual processing. '+feeRule
    : service==='economy' ? 'Economy has no small-order fee.'
    : service==='guaranteed' ? 'Priority adds one '+fee+' small-order fee, even if a match is found.'
    : 'Choose Economy at no extra cost or Priority for '+fee+'.'
  const economy = 'If you’re still waiting on business day '+policy.economyDays+', we’ll check in and then remind you weekly. '+
    'Matching continues indefinitely without a reply. You can keep waiting for free, upgrade to Priority for '+fee+
    ' or cancel for a full refund. Economy has no guaranteed mailing date.'
  const priority = 'Priority includes mailing within three business days after proof approval and confirmed payment. '+
    'This simulation assumes the printer can meet the cutoff.'
  const timing = service==='economy' ? economy
    : service==='guaranteed' ? priority
    : service==='choose' ? economy+' '+priority
    : service==='individual' ? 'Processed individually. Confirm the processing date separately.'
    : 'Regular processing. No extra wait for a batch.'
  // A deterministic change detector for the local exercise, not an authorization token.
  const signature = JSON.stringify([selection,policy,service,feeCents])
  return {eligible,service,feeCents,reason,timing,exclusions,blockedReason,signature}
}
