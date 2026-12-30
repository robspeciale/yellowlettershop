import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import {
  allowSchema, inputs, viewSchema, type OwnerDetails, type PafClient, type PafView,
} from '@/lib/paf/contract'
import { confirmedOwner } from '@/lib/paf/fixtures'
import { pilotValidationPolicy } from './pilot-validation'
import { billingClaim, transferEvent } from './billing-reservation'
import { readPafLedger } from './paf-ledger'

export { createPafLedger } from './paf-ledger'

const token = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/)
const count = z.number().int().safe().positive()
const identity = z.object({ team:token, ownerRef:token, supplier:token })
const selection = identity.extend({
  list:token, revision:count, selection:token, purpose:token, rows:count,
})
const evidence = selection.extend({
  verifiedAt:z.string().datetime(), verified:z.literal(true), rules:z.literal('ncoalink-sim-v1'),
}).strict()

// Server-owned rehearsal facts. Never bind a customer's request body to these fields.
export const facts = selection.extend({
  service:z.enum(['signup','checkout','cass','ncoalink']),
  actor:token.nullable(), authorized:z.boolean(), actorTeam:token, authorizedOwner:token,
  listTeam:token, listOwner:token, listRevision:count, source:z.enum(['owned','melissa','purchased']),
  mailingRights:z.boolean(), billingApproved:z.boolean(), genuine:z.boolean(), standalone:z.boolean(),
  format:token, reconciled:z.boolean(), job:token, draft:token, attempt:token, costCents:count,
  prior:evidence.nullable(),
}).strict()
export type YlsPafJob = z.infer<typeof facts>

export function fictionalYlsJob(ownerRef = 'owner-a', team = 'team-a'):YlsPafJob {
  return {
    team, ownerRef, supplier:'supplier-a', list:'list-a', revision:1, selection:'selection-a',
    purpose:'mailing', rows:10, service:'ncoalink', actor:'operator-a', authorized:true,
    actorTeam:team, authorizedOwner:ownerRef, listTeam:team, listOwner:ownerRef, listRevision:1,
    source:'owned', mailingRights:true, billingApproved:true, genuine:true, standalone:false,
    format:'postcard_4x6', reconciled:true, job:'job-a', attempt:'attempt-a', draft:'draft-a',
    costCents:100, prior:null,
  }
}

type Options = {
  client:PafClient
  ledger:string
  current:()=>YlsPafJob
  now?:()=>Date
  // Rehearse an interruption after handoff. No upload, list, PAF ID or supplier adapter is exposed.
  receipt?:()=>Promise<'confirmed' | 'unknown' | {confirmed:true; guid:string}>
}
type Outcome = 'simulated' | 'held' | 'uncertain' | 'independent' | 'reused'

function hold():never {
  throw Error('YLS verification required.')
}

function usable(view:PafView, now:number) {
  return view.status === 'verified' && view.verifiedAt !== null && view.expiresAt !== null &&
    Date.parse(view.verifiedAt) <= now && now < Date.parse(view.expiresAt)
}

/** Local-only server adapter. Each instance has one fixed service identity and authorized scope. */
export class YlsPafSimulation {
  private readonly scope:string[]

  constructor(private readonly options:Options) {
    const { team, supplier, ownerRef } = identity.parse(options.current())
    this.scope = [team, supplier, ownerRef]
  }

  private clock() {
    const now = this.options.now?.().getTime() ?? Date.now()
    if (!Number.isFinite(now)) hold()
    return now
  }

  private ledger() {
    return readPafLedger(this.options.ledger,this.scope)
  }

  private current() {
    const job = facts.parse(this.options.current())
    const [team, supplier, ownerRef] = this.scope
    if (process.env.NODE_ENV === 'production' || !job.actor || !job.authorized ||
        job.team !== team || job.actorTeam !== team || job.supplier !== supplier ||
        job.ownerRef !== ownerRef || job.authorizedOwner !== ownerRef) hold()
    return job
  }

  private authorized(original?:YlsPafJob) {
    const job = this.current()
    if (job.service !== 'ncoalink' || !job.reconciled || job.purpose !== 'mailing' ||
        job.listTeam !== job.team || job.listOwner !== job.ownerRef || job.listRevision !== job.revision ||
        !job.mailingRights || job.source !== 'owned' || !job.billingApproved || !job.genuine ||
        job.format !== 'postcard_4x6' || job.standalone ||
        (original && JSON.stringify(job) !== JSON.stringify(original))) hold()
    return job
  }

  private eligibility(job:YlsPafJob, ledger = this.ledger()) {
    const policy = pilotValidationPolicy
    if (policy.pilotOpen || policy.paidValidation || policy.freeMonthStarted || policy.standalone ||
        policy.feeCents || policy.creditCents || !policy.included) hold()
    if (ledger.denyKey) hold()

    // A separate same-purpose receipt can avoid a submission. Approval alone never proves reuse.
    if (job.prior) {
      const age = this.clock() - Date.parse(job.prior.verifiedAt)
      if (!(age >= 0 && age < 86_400_000) ||
          JSON.stringify(selection.parse(job.prior)) !== JSON.stringify(selection.parse(job))) hold()
      return 'reused'
    }
    if (!ledger.billing.eligible(billingClaim(job))) hold()
    return 'fresh'
  }

  private remember(view:PafView) {
    if (/SIM-[A-F0-9]{16}/i.test(view.nextAction)) hold()
    const ledger = this.ledger()
    if ((ledger.ref && ledger.ref !== view.ref) || view.revision < ledger.revision) hold()
    if (view.revision > ledger.revision) {
      ledger.append({ type:'link', ref:view.ref, revision:view.revision })
    }
    if (ledger.denyKey) hold()
  }

  async request(details:OwnerDetails, key:string):Promise<PafView> {
    try {
      const job = this.authorized()
      if (this.eligibility(job) !== 'fresh') hold()
      const input = inputs.request.parse({ ownerRef:job.ownerRef, details, key })
      if (!confirmedOwner('yls',job.team,job.supplier,job.ownerRef,input.details)) hold()
      const view = viewSchema.parse(await this.options.client.request(input))
      this.remember(view)
      this.authorized(job)
      return view
    } catch {
      return hold()
    }
  }

  async status():Promise<PafView> {
    try {
      const job = this.authorized()
      const { ref, denyKey } = this.ledger()
      if (!ref || denyKey) hold()
      const view = viewSchema.parse(await this.options.client.status({ ref }))
      this.remember(view)
      this.authorized(job)
      return view
    } catch {
      return hold()
    }
  }

  async revoke():Promise<'revoked' | 'pending' | 'held'> {
    try {
      // Removing access must still work after list permissions or billing eligibility change.
      this.current()
      const ledger = this.ledger()
      if (ledger.acknowledged) return 'revoked'
      const key = ledger.denyKey ?? randomUUID()
      if (!ledger.denyKey) ledger.append({ type:'disconnect', key })
      if (!ledger.ref) return 'pending'
      try {
        const result = viewSchema.parse(await this.options.client.revoke({ ref:ledger.ref, key }))
        if (result.status !== 'revoked' || result.ref !== ledger.ref || result.revision < ledger.revision) {
          return 'pending'
        }
        const latest = this.ledger()
        if (!latest.acknowledged) latest.append({ type:'ack', key })
        return 'revoked'
      } catch {
        return 'pending'
      }
    } catch {
      return 'held'
    }
  }

  async submit():Promise<Outcome> {
    let reserved = false
    try {
      const snapshot = facts.parse(this.options.current())
      if (snapshot.service !== 'ncoalink') return 'independent'
      const job = this.authorized(snapshot)
      if (this.eligibility(job) === 'reused') return 'reused'
      const view = await this.status()
      if (!usable(view,this.clock())) hold()
      this.authorized(job)
      if (this.eligibility(job) !== 'fresh') hold()
      const { revision } = allowSchema.parse(await this.options.client.verify({
        ref:view.ref, revision:view.revision, ownerRef:job.ownerRef,
        job:job.job, attempt:job.attempt, key:randomUUID(),
      }))

      // Discard the synthetic ID in memory. Any change during the round trip stops handoff.
      this.authorized(job)
      const before = this.ledger()
      if (!usable(view,this.clock()) || revision !== view.revision || before.revision !== revision ||
          before.ref !== view.ref || this.eligibility(job,before) !== 'fresh') hold()
      const claim = billingClaim(job,undefined,this.clock())
      before.append(claim)
      reserved = true
      const answer = this.options.receipt ? await this.options.receipt() : 'confirmed'
      // A supplier withdrawal can arrive while the fictional job is in flight. A lost
      // response or changed central revision leaves the original reservation open.
      if (answer==='unknown') return 'uncertain'
      // The original one-step fixture supplies a fresh synthetic receipt. Explicit fixtures
      // let both services observe the same receipt and test duplicate ownership.
      const guid = answer==='confirmed' ? randomUUID() :
        z.object({confirmed:z.literal(true),guid:z.string().uuid()}).strict().parse(answer).guid
      const latest = await this.status()
      const after = this.ledger()
      this.authorized(job)
      if (after.denyKey || after.revision !== revision ||
          latest.revision !== revision || !usable(latest,this.clock())) return 'uncertain'
      after.append(transferEvent(claim,'finish',guid,this.clock()))
      return 'simulated'
    } catch {
      // Before reservation, no upload was possible. After it, reconcile the original attempt.
      return reserved ? 'uncertain' : 'held'
    }
  }

  reconcile(originalJob:string, confirmedCents:number):'reconciled' | 'held' {
    try {
      const original = this.current()
      if (original.service !== 'ncoalink' || original.job !== originalJob) hold()
      const ledger = this.ledger()
      ledger.append({ type:'reconcile',binding:billingClaim(original).binding,cents:confirmedCents,reason:'reviewed' })
      return 'reconciled'
    } catch {
      return 'held'
    }
  }
}
