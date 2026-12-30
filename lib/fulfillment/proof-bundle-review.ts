// Offline only. No submission, payment or production interface.
import { createHash } from 'node:crypto'
import { isDeepStrictEqual as same } from 'node:util'
import { z } from 'zod'
import { FictionalProofBundle, type ProofBundleIdentity, type ProofBundleScope } from './proof-bundle'
import type { ProofComparison } from './proof-comparison'
import { pinProofComparison, proofDifferences } from './proof-revision-comparison'

const hash = (value:Uint8Array|string) => createHash('sha256').update(value).digest('hex')
const id = z.string().regex(/^fictional-[A-Za-z0-9_-]{1,100}$/)
const eligible = z.object({
  customerApprovalValid:z.literal(true), captureConfirmed:z.literal(true), orderReceiptVerified:z.literal(true),
  heldAtPrinter:z.literal(true), listCurrent:z.literal(true), productionEligible:z.literal(true),
  cancelled:z.literal(false), refunded:z.literal(false), disputed:z.literal(false),
  excluded:z.literal(false), approvalsStopped:z.literal(false),
}).strict()
export type FictionalEligibility = Record<keyof z.infer<typeof eligible>,boolean>
type Baseline = Parameters<typeof pinProofComparison>[1] & {
  slot:string
  original:Uint8Array
  originalSha256:string
  expectedMergedPdf:Uint8Array
  expectedSha256:string
  approvedCsv:string
}
type FileReview = {
  slot:string
  report:ProofComparison
  expectedSha256:string
  changes?:ReturnType<typeof proofDifferences>
}
type Review = {identity:ProofBundleIdentity; files:FileReview[]; state:'manual-review'|'correction'|'matched'}
type Kind = 'written'|'portal'
type Decision = {kind:Kind; identity:ProofBundleIdentity; reviewer:string; decisionId:string}
type Attempt = {decision:Decision; receiptId?:string}

function check(value:unknown):asserts value {
  if (!value) throw Error('Hold this fictional order for manual review')
}

function baseline(input:Baseline,scope:ProofBundleScope) {
  const {slot,original,originalSha256,expectedSha256,...options} = input
  const source = Uint8Array.from(original)
  check(hash(source)===originalSha256 && hash(options.expectedMergedPdf)===expectedSha256 &&
    hash(options.approvedCsv)===scope.listRevision)
  const compare = pinProofComparison(source,options)
  return {slot,expectedSha256,compare:(bytes:Uint8Array)=>compare(source,bytes)}
}

// One exercise owns one immutable set of customer-approved pieces. Each slot
// has its own independent expected PDF. No delivery can supply the baseline.
export class FictionalBundleReview {
  readonly #bundle:FictionalProofBundle
  readonly #scope:ProofBundleScope
  readonly #reviewer:string
  readonly #references:ReturnType<typeof baseline>[]
  readonly #reviews:Review[] = []
  readonly #attempts:Attempt[] = []
  #pending:Promise<void> = Promise.resolve()
  #conflict = false

  constructor(bundle:FictionalProofBundle,scope:ProofBundleScope,reviewer:string,inputs:readonly Baseline[]) {
    // The renderer understands only the static, two-sided 4 x 6 profile.
    check(scope.productId==='postcard_4x6')
    this.#scope = structuredClone(scope)
    this.#reviewer = id.parse(reviewer)
    this.#references = inputs.map(input=>baseline(input,scope))
    check(inputs.length>0 && new Set(inputs.map(item=>item.slot)).size===inputs.length)
    this.#bundle = bundle
    bundle.startReview()
  }

  // Serialize admitted revisions even if a new notification arrives while rendering.
  // Replays and concurrent readers share the same result. Supersession is immediate.
  async review(identity:ProofBundleIdentity) {
    const admitted = this.#bundle.latest()
    check(admitted && same(admitted,identity))
    const {revision,manifestDigest,keyDigest,...scope} = admitted
    check(same(scope,this.#scope))
    const work = this.#pending.then(async()=>{
      for (const item of this.#bundle.history()) {
        if (item.revision>revision || this.#reviews.some(r=>same(r.identity,item))) continue
        await this.#evaluate(item)
      }
    })
    this.#pending = work
    await work
    const review = this.#reviews.find(r=>same(r.identity,admitted))
    check(review && review.identity.manifestDigest===manifestDigest && review.identity.keyDigest===keyDigest)
    return structuredClone(review)
  }

  async #evaluate(identity:ProofBundleIdentity) {
    const files = this.#bundle.files(identity)
    const review:Review = {identity,files:[],state:'manual-review'}
    this.#reviews.push(review)
    if (files.length!==this.#references.length) return
    for (const ref of this.#references) {
      const file = files.find(f=>f.slot===ref.slot)
      if (!file) return
      const report = await ref.compare(file.bytes)
      if (report.proofSha256!==file.sha256 || report.listRevision!==identity.listRevision) return
      review.files.push({slot:ref.slot,report,expectedSha256:ref.expectedSha256})
    }
    // Failed or incomplete rendering cannot establish that an earlier issue was fixed.
    if (review.files.some(f=>f.report.grade==='E' || !f.report.pixelEvidence)) return
    for (const file of review.files) {
      const history = this.#reviews.filter(r=>r.state!=='manual-review')
        .map(r=>r.files.find(f=>f.slot===file.slot)!.report.issues)
      file.changes = proofDifferences(history,file.report.issues)
    }
    review.state = review.files.every(f=>['A','B'].includes(f.report.grade)) ? 'matched' : 'correction'
  }

  #current(identity:ProofBundleIdentity,checks:FictionalEligibility) {
    const review = this.#reviews.at(-1)
    return !this.#conflict && !!review && review.state==='matched' &&
      same(review.identity,identity) && same(identity,this.#bundle.latest()) &&
      eligible.safeParse(checks).success
  }

  // Both choices are explicit. Never switch channels or approve a replacement
  // automatically after a written decision that could have started production.
  decide(kind:Kind,identity:ProofBundleIdentity,reviewer:string,checks:FictionalEligibility) {
    check(reviewer===this.#reviewer && this.#current(identity,checks))
    const written = this.#attempts[0]
    if (kind==='written') {
      check(!written)
      this.#bundle.consume(identity)
    } else {
      check(kind==='portal' && this.#attempts.length===1 && written.receiptId &&
        same(written.decision.identity,identity))
    }
    const decisionId = hash(JSON.stringify([kind,this.#reviews.at(-1)!.identity,reviewer]))
    const decision = {kind,identity:structuredClone(identity),reviewer,decisionId}
    this.#attempts.push({decision})
    return structuredClone(decision)
  }

  // An exact late receipt can settle its own history, never a newer revision.
  reconcile(decision:Decision,receiptId:string) {
    const attempt = this.#attempts.find(item=>same(item.decision,decision))
    check(attempt && id.safeParse(receiptId).success)
    if (attempt.receiptId && attempt.receiptId!==receiptId) {
      this.#conflict = true
      throw Error('Conflicting fictional receipt')
    }
    this.#bundle.claimReceipt(receiptId,attempt.decision.decisionId,()=>{this.#conflict=true})
    attempt.receiptId = receiptId
  }

  snapshot(checks:FictionalEligibility) {
    const current = this.#bundle.latest()
    const confirmed = (kind:Kind)=>this.#attempts.some(item=>item.decision.kind===kind &&
      !!item.receiptId && same(item.decision.identity,current))
    const written = confirmed('written')
    const portal = confirmed('portal')
    return structuredClone({
      reviews:this.#reviews, attempts:this.#attempts, written, portal,
      awaitingReceipt:this.#attempts.some(a=>!a.receiptId), receiptConflict:this.#conflict,
      simulationComplete:!!current && written && portal && this.#current(current,checks),
      productionReleased:false as const,
    })
  }
}
