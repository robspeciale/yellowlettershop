import { createHash, randomUUID, type KeyObject } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { LocalCassSimulation } from './cass-simulation'
import { facts, type YlsPafJob } from './paf-simulation'
import { readPafLedger } from './paf-ledger'
import { estimateValidationCents, pilotValidationPolicy, simulatePilotValidation } from './pilot-validation'
import { postalKey } from './postal-key'
import { coverage, timely, unavailable, verifyStatement, type Coverage } from './validation-statement'

const token = z.string().regex(/^[A-Za-z0-9-]{1,80}$/)
const positive = z.number().int().positive().safe()
const recipient = z.object({
  ref:token, revision:positive, address_line_1:z.string().min(1).max(500),
  address_line_2:z.string().max(500), city:z.string().min(1).max(255),
  state:z.string().regex(/^[A-Z]{2}$/), zip:z.string().regex(/^\d{5}(-\d{4})?$/),
  excluded:z.boolean(),
}).strict()
const batch = z.array(recipient).min(1).max(pilotValidationPolicy.maxFresh)

// Original YLS receipts from the test authority. Never propagate a reused
// result as a new original, or trust a customer-supplied "paid" or "valid".
const original = z.object({
  v:z.literal(1), job:token, owner:token, team:token, supplier:token,
  service:z.literal('CASS'), purpose:z.literal('mailing'), source:z.literal('customer-owned'),
  verdict:z.literal('confirmed'), reviewed:z.literal(true), original:z.literal(true),
  validatedAt:positive, validUntil:positive, row:recipient,
}).strict()

const snapshot = z.object({
  job:facts, rows:batch, mailAt:positive, historyComplete:z.literal(true),
  originals:z.array(original).max(pilotValidationPolicy.maxFresh),
  linked:z.array(recipient).max(pilotValidationPolicy.maxFresh),
  link:token.nullable(), linkActive:z.boolean(), providerRights:z.boolean(),
  approvedFresh:z.array(token).max(pilotValidationPolicy.maxFresh),
}).strict()

export type MailingSnapshot = z.infer<typeof snapshot>
type Stage = 'intake' | 'checkout' | 'retry' | 'release'
type Inputs = {
  ledger:string
  assignment?:string
  current:()=>MailingSnapshot
  now:()=>number
  // An in-process test callback only. No remote client or secrets.
  partner?:{ key:KeyObject; statement:(challenge:string)=>unknown }
}
type Plan = { result:Coverage; fresh:string[]; checked:MailingSnapshot; now:number }

// Capture this once at selection review, never when consuming a result.
// Include exact local fields. A postal duplicate key is not an equality test.
export function approvedSelection(input:MailingSnapshot) {
  const {job,rows,link,mailAt} = snapshot.parse(input)
  return createHash('sha256').update(JSON.stringify([
    'yls-reuse-simulation-v1',job.team,job.ownerRef,job.supplier,job.list,job.revision,
    job.purpose,job.format,job.service,job.draft,link,mailAt,rows,
  ])).digest('hex')
}

function scope(job:YlsPafJob) {
  return [job.team,job.supplier,job.ownerRef]
}

function allowed(input:MailingSnapshot,now:number,historical=false) {
  const {job,rows,mailAt,link,linkActive,providerRights} = input
  const policy = pilotValidationPolicy
  if (process.env.NODE_ENV === 'production' || policy.pilotOpen || policy.paidValidation ||
    policy.freeMonthStarted || !policy.included || policy.standalone || policy.separateCredits ||
    !providerRights || (!historical && !timely(now,now,mailAt)) || (!!link !== linkActive) ||
    job.prior || job.service !== 'cass' || !job.genuine || job.standalone || !job.reconciled ||
    job.format !== 'postcard_4x6' || job.purpose !== 'mailing' || job.source !== 'owned' ||
    !job.mailingRights || !job.authorized || !job.actor || job.actorTeam !== job.team ||
    job.authorizedOwner !== job.ownerRef || job.listOwner !== job.ownerRef || job.team !== job.listTeam ||
    job.listRevision !== job.revision || job.rows !== rows.length || job.selection !== approvedSelection(input)) return false

  // Ambiguous duplicate destinations need review rather than another check.
  // A second local approval cannot change the original partner mapping.
  const linked = new Map(input.linked.map(row=>[row.ref,row]))
  if (linked.size !== input.linked.length || linked.size !== (link ? rows.length : 0)) return false
  const unique = new Set<string>()
  for (const row of rows) {
    const key = postalKey(row)
    if (!key || row.excluded || !row.city.trim() || unique.has(key) ||
      (link && !isDeepStrictEqual(row,linked.get(row.ref)))) return false
    unique.add(key)
  }
  return new Set(rows.map(row=>row.ref)).size === rows.length
}

// A receipt or cancellation may arrive after the mailing has expired.
// This historical read is never used by plan() to allow a new claim.
export function transferSnapshot(value:unknown,now:number,historical:boolean) {
  const result = snapshot.parse(value)
  return allowed(result,now,historical) && result.link ? result : null
}

function assess(input:MailingSnapshot, now:number, key:KeyObject|undefined, challenge:string, statement:unknown) {
  const {rows,link,job,mailAt} = input
  const covered = new Set<string>()
  if (link) {
    if (!key) return null
    const proof = verifyStatement(statement,key,{
      link,team:job.team,owner:job.ownerRef,draft:job.draft,revision:job.revision,mailAt,challenge,
      rows:rows.map(row=>({ref:row.ref,revision:row.revision,zip4:row.zip.length===10})),
    },now)
    if (!proof) return null
    for (const ref of proof.keys()) covered.add(ref)
  }
  const selected = new Map(rows.map(row=>[row.ref,row]))
  const prior = new Set<string>()
  for (const result of input.originals) {
    const {ref} = result.row
    if (prior.has(ref) || result.team !== job.team || result.owner !== job.ownerRef ||
      result.supplier !== job.supplier || !isDeepStrictEqual(result.row,selected.get(ref)) ||
      result.row.zip.length !== 10 || mailAt >= result.validUntil ||
      !timely(result.validatedAt,now,mailAt)) return null
    prior.add(ref)
    covered.add(ref)
  }
  const fresh = rows.map(row=>row.ref).filter(ref=>!covered.has(ref)).sort()
  if (!fresh.length) {
    const checked = simulatePilotValidation([{
      type:'check',id:job.job,draftId:job.draft,revision:job.revision,submitted:rows.length,mailed:rows.length,
      eligibleReuse:true,genuine:true,costCents:0,outcome:'completed',
    }]).results[0]
    if (checked.status !== 'reused' || checked.manualReview) return null
  }
  return { result:coverage(rows.length,covered.size), fresh, checked:input, now }
}

/**
 * Local YLS server rehearsal only. A fresh comparison is required at each
 * boundary. No result from this class authorizes checkout or production.
 */
export class LocalMailingValidation {
  private readonly identity:string[]
  private readonly reviewed:string
  private nextChallenge?:string

  constructor(private readonly input:Inputs) {
    const initial = facts.parse(input.current().job)
    this.identity = scope(initial)
    this.reviewed = initial.selection
  }

  // The local duplex test driver needs to send the nonce before reading
  // the separately signed response. Each plan consumes it even on denial.
  prepareChallenge() {
    this.nextChallenge = randomUUID()
    return this.nextChallenge
  }

  private plan(progress=false):Plan|null {
    const challenge = this.nextChallenge ?? randomUUID()
    this.nextChallenge = undefined
    const input = snapshot.safeParse(this.input.current())
    if (!input.success || input.data.job.selection !== this.reviewed ||
        !isDeepStrictEqual(scope(input.data.job),this.identity) ||
        !allowed(input.data,this.input.now())) return null
    const partner = this.input.partner
    if (!!partner !== !!input.data.link) return null
    const statement = partner?.statement(challenge)
    // A revocation or edit during verification invalidates even a good reply.
    const current = snapshot.safeParse(this.input.current())
    if (!current.success || !isDeepStrictEqual(input.data,current.data)) return null
    const ledger = readPafLedger(this.input.ledger,this.identity)
    if (!progress && ledger.billing.summary().unresolved) return null
    const now = this.input.now()
    if (!allowed(current.data,now)) return null
    return assess(current.data,now,partner?.key,challenge,statement)
  }

  check(stage:Stage):Coverage {
    try {
      if (!['intake','checkout','retry','release'].includes(stage)) return unavailable()
      return this.plan()?.result ?? unavailable()
    } catch {
      // Unavailable history, key or ledger must not become a fresh submission.
      return unavailable()
    }
  }

  private attempt(progress:boolean, action:(job:LocalCassSimulation)=>boolean):Coverage {
    try {
      const plan = this.plan(progress)
      if (!plan) return unavailable()
      const {fresh,result,checked,now} = plan
      const {job} = checked
      if (!fresh.length) return progress ? unavailable() : result
      const current = snapshot.parse(this.input.current())
      if (!isDeepStrictEqual(current,checked) ||
        !job.billingApproved || !isDeepStrictEqual(current.approvedFresh.sort(),fresh) ||
        estimateValidationCents(fresh.length) !== job.costCents) return unavailable()
      const subset = {...job,rows:fresh.length}
      const cass = new LocalCassSimulation({
        ledger:this.input.ledger, current:()=>subset, selected:()=>fresh, now:()=>now,
        assignment:this.input.assignment,
      })
      return action(cass) ? {...result,outcome:'fresh'} : unavailable()
    } catch {
      return unavailable()
    }
  }

  // Only this explicit action can reserve an authorized uncovered batch.
  start() {
    return this.attempt(false,cass=>cass.start())
  }

  uploaded(guid:string) {
    return this.attempt(true,cass=>cass.uploaded(guid)).outcome === 'fresh'
  }

  claimProcessing(guid:string) {
    return this.attempt(true,cass=>cass.claimProcessing(guid)).outcome === 'fresh'
  }

  confirm(guid:string) {
    return this.attempt(true,cass=>cass.confirm(guid)).outcome === 'fresh'
  }

  claimDownload(guid:string) {
    return this.attempt(true,cass=>cass.claimDownload(guid)).outcome === 'fresh'
  }

  save(guid:string,returned:readonly string[]) {
    return this.attempt(true,cass=>cass.save(guid,returned)).outcome === 'fresh'
  }

  finish(guid:string) {
    return this.attempt(true,cass=>cass.finish(guid)).outcome === 'fresh'
  }
}
