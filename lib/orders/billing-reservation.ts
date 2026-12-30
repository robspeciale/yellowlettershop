import { createHash } from 'node:crypto'
import { z } from 'zod'
import { pilotValidationPolicy, simulatePilotValidation, type PilotValidationEvent } from './pilot-validation'
import type { YlsPafJob } from './paf-simulation'
import { retrievalWindowMs } from './accuzip-billing-evidence'

const digest = z.string().regex(/^[a-f0-9]{64}$/)
const positive = z.number().int().safe().positive()
const time = z.number().int().safe().nonnegative().max(8_640_000_000_000_000)
const digestOf = (value:unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const ids = z.array(z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/)).max(pilotValidationPolicy.maxFresh)

export class BillingHold extends Error {}

function requireMatch(condition:unknown):asserts condition {
  if (!condition) throw new BillingHold('Hold the original validation reservation for review.')
}

const reservation = z.object({
  type:z.literal('reserve'), service:z.enum(['cass','ncoalink']), binding:digest,
  job:digest, draft:digest, attempt:digest, rows:positive, revision:positive, cost:positive,
  createdAtMs:time.max(8_640_000_000_000_000-retrievalWindowMs),
}).strict()
const stages = ['uploaded','requested','confirmed','downloading','saved','finish'] as const
const progress = z.object({
  type:z.enum(stages), binding:digest, transfer:digest, atMs:time,
}).strict()
const resolution = z.object({
  type:z.literal('reconcile'), binding:digest, cents:z.number().int().safe().nonnegative()
    .max(Math.floor(Number.MAX_SAFE_INTEGER / 10)),
  reason:z.enum(['failed','cancelled','reviewed']), transfer:digest.optional(),
}).strict()

export const billingEvent = z.union([reservation,progress,resolution])
export type BillingEvent = z.infer<typeof billingEvent>
type Claim = z.infer<typeof reservation>
type Stage = typeof stages[number]
type Pending = { claim:Claim; scope:string; transfer?:string; stage:'reserve'|Stage; lastMs:number }

export function selectedIds(input:readonly string[], rows:number) {
  const selected = ids.parse(input)
  requireMatch(selected.length===rows && new Set(selected).size===rows)
  return selected.sort()
}

// The server owns the snapshot. Neither the approved selection nor a reusable supplier ID
// is written to the local rehearsal journal. The attempt key alone never defines a new job.
export function billingClaim(job:YlsPafJob, rowIds?:readonly string[], createdAtMs=Date.now()):Claim {
  const policy = pilotValidationPolicy
  requireMatch(process.env.NODE_ENV!=='production' && !policy.pilotOpen && !policy.paidValidation &&
    !policy.freeMonthStarted && !policy.standalone && !policy.separateCredits && !policy.feeCents &&
    !policy.creditCents && policy.included && job.billingApproved && job.genuine && !job.standalone &&
    job.source==='owned' && job.mailingRights && job.format==='postcard_4x6' && job.purpose==='mailing' &&
    job.actor && job.authorized && job.team===job.actorTeam && job.team===job.listTeam &&
    job.ownerRef===job.authorizedOwner && job.ownerRef===job.listOwner && job.revision===job.listRevision &&
    !job.prior && job.reconciled)
  const selected = job.service==='cass' ? selectedIds(rowIds ?? [],job.rows) : job.selection
  // Use stable team-level job and draft keys across edits, owner changes and services.
  const key = (value:string) => digestOf([job.team, value.toLowerCase()])
  return reservation.parse({
    type:'reserve', service:job.service, createdAtMs, job:key(job.job), draft:key(job.draft), attempt:key(job.attempt),
    rows:job.rows, revision:job.revision, cost:job.costCents,
    binding:digestOf(['yls-validation-v1',job.team,job.ownerRef,job.supplier,job.list,job.revision,
      job.selection,selected,job.rows,job.purpose,job.service,job.format,job.job,job.draft,job.attempt,job.costCents]),
  })
}

export function transferEvent(claim:Claim, type:Stage, guid:string, atMs=claim.createdAtMs) {
  return progress.parse({ type,binding:claim.binding,transfer:digestOf(z.string().uuid().parse(guid).toLowerCase()),atMs })
}

// One history per local run, shared by CASS and NCOALink, across teams and application restarts.
export class BillingBook {
  private readonly history:PilotValidationEvent[] = []
  private readonly jobs = new Set<string>()
  private readonly attempts = new Set<string>()
  private readonly transfers = new Set<string>()
  private pending?:Pending
  private settlements = 0
  private processingClaims = 0
  private downloadClaims = 0

  private check(claim:Claim) {
    return {
      type:'check', id:claim.job, draftId:claim.draft, revision:claim.revision, submitted:claim.rows,
      mailed:claim.rows, genuine:true, eligibleReuse:false, costCents:claim.cost, outcome:'completed',
    } as const
  }

  // The policy also checks header-inclusive cost, estimated margin, remaining budget and draft reuse.
  eligible(claim:Claim) {
    if (this.pending || this.jobs.has(claim.job) || this.attempts.has(claim.attempt)) return false
    const result = simulatePilotValidation([...this.history,this.check(claim)]).results.at(-1)
    return result?.status==='fresh' && !result.manualReview
  }

  apply(event:BillingEvent,scope:string) {
    if (event.type==='reserve') {
      requireMatch(this.eligible(event))
      this.jobs.add(event.job)
      this.attempts.add(event.attempt)
      this.history.push({...this.check(event),mailed:0,outcome:'uncertain'})
      this.pending = {claim:event,scope,stage:'reserve',lastMs:event.createdAtMs}
      return
    }
    const open = this.pending
    requireMatch(open && open.scope===scope && open.claim.binding===event.binding)
    const last = this.history.at(-1)
    requireMatch(last?.type==='check' && last.id===open.claim.job && last.outcome==='uncertain')
    if (event.type==='reconcile') {
      // A cost-only decision never certifies rows or returns the draft slot or reservation.
      requireMatch(open.stage!=='saved' && event.transfer===open.transfer)
      this.history.push({type:'resolve',id:'review-'+open.claim.job,checkId:last.id,costCents:event.cents})
      this.pending = undefined
      return
    }
    requireMatch(event.atMs>=open.lastMs)
    // Start the local clock conservatively at the first possible handoff. Late evidence
    // may close the original job but must never authorize another billable transfer.
    if (event.type==='requested' || event.type==='downloading') {
      requireMatch(event.atMs < open.claim.createdAtMs + retrievalWindowMs)
    }
    if (open.claim.service==='ncoalink') {
      // The PAF fixture models one verified, combined handoff. Ordinary CASS uses every step below.
      requireMatch(open.stage==='reserve' && event.type==='finish')
    } else {
      const next = open.stage==='reserve' ? stages[0] : stages[stages.indexOf(open.stage)+1]
      requireMatch(next===event.type)
    }
    if (!open.transfer) {
      requireMatch(!this.transfers.has(event.transfer))
      this.transfers.add(event.transfer)
      open.transfer = event.transfer
    }
    requireMatch(event.transfer===open.transfer)
    open.stage = event.type
    open.lastMs = event.atMs
    if (event.type==='requested') this.processingClaims++
    if (event.type==='downloading') this.downloadClaims++
    if (event.type==='finish') {
      last.outcome = 'completed'
      last.mailed = last.submitted
      this.settlements++
      this.pending = undefined
    }
  }

  summary() {
    const budget = simulatePilotValidation(this.history)
    requireMatch(budget.results.every(r=>r.status==='fresh' || r.status==='resolved'))
    return {
      reservations:budget.batches, attempts:this.attempts.size, settlements:this.settlements,
      processingClaims:this.processingClaims, downloadClaims:this.downloadClaims,
      spentCents:budget.spentCents, remainingCents:budget.remainingCents, unresolved:budget.unresolved,
      feeCents:pilotValidationPolicy.feeCents, creditCents:pilotValidationPolicy.creditCents,
    }
  }
}
