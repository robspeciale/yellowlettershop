// Stage 2 only. All identities, files, decisions and receipts belong to a fictional in-memory job.
import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import type { ProofComparison } from './proof-comparison'
import { proofDifferences } from './proof-revision-comparison'

const hash = (value: Uint8Array | string) => createHash('sha256').update(value).digest('hex')
const digest = z.string().regex(/^[a-f0-9]{64}$/)
const id = z.string().regex(/^[A-Za-z0-9_.-]{1,128}$/)
const reference = z.object({
  ownerId: id, orderId: id, jobId: id, productId: id, listRevision: id,
  approvalRevision: id, originalSha256: digest,
})
const approval = reference.extend({ approvedAt: z.string().datetime({ offset: true }), reviewerId: id })
const revision = reference.extend({ revision: z.number().int().positive().safe(), proofSha256: digest })
const comparison = z.object({
  originalSha256: digest, proofSha256: digest, listRevision: id,
  engineVersion: z.string().trim().min(1), ruleVersion: z.string().trim().min(1),
  grade: z.enum(['A', 'B', 'C', 'D', 'E']),
  issues: z.array(z.object({
    page: z.number().int().positive(), location: z.string().trim().min(1),
    expected: z.string(), actual: z.string(), severity: z.enum(['B', 'C', 'D', 'E']),
  })),
})

export type SimulatedApproval = z.infer<typeof approval>
export type SimulatedProof = z.infer<typeof revision>
export type SimulatedEligibility = {
  latest: SimulatedProof
  customerApprovalValid: boolean
  paymentCaptured: boolean
  productionEligible: boolean
  cancelled: boolean
  productionHold: boolean
}

type Compare = (original: Uint8Array, proof: Uint8Array) => ProofComparison | Promise<ProofComparison>
type Issue = ProofComparison['issues'][number]
type Draft = { body: string; sha256: string }
type Review = {
  proof: SimulatedProof
  pdf: Uint8Array
  comparison?: ProofComparison
  disposition: 'comparing' | 'manual-review' | 'needs-corrections' | 'check-eligibility'
  draft?: Draft
  resolved: Issue[]
  remaining: Issue[]
  reintroduced: Issue[]
  introduced: Issue[]
}
type Communication = {
  kind: 'would-approve' | 'would-request-correction'
  proof: SimulatedProof
  body: string
  reviewerId?: string
  reason?: string
  communicationId: string
  receiptId?: string
}
type Event = { at: string; revision: number; action: string; detail: unknown }

// Shared by fictional jobs in one exercise. Registration models a separately verified
// supplier lookup. An incoming callback alone cannot establish any of these associations.
export class SimulatedProofRequests {
  readonly #used = new Map<string, string>()
  readonly #reviewed = new Set<string>()
  #stopped = false

  // A revision never gets a fresh decision history, even after a lost reply.
  startReview(jobId:string) {
    if (this.#reviewed.has(jobId)) throw Error('This job is already under review')
    this.#reviewed.add(jobId)
  }

  stopApprovals() {
    this.#stopped = true
  }

  get approvalsStopped() { return this.#stopped }
  readonly #latest = new Map<string, { proof: SimulatedProof; keyDigest: string; active: boolean }>()

  register(key: string, input: SimulatedProof) {
    if (typeof key !== 'string' || !key.trim() || key !== key.trim()) throw Error('Missing fictional request key')
    const proof = revision.parse(input)
    const keyDigest = hash(key)
    const owner = this.#used.get(keyDigest)
    const previous = this.#latest.get(proof.jobId)
    if (owner) {
      const conflict = this.#latest.get(owner)
      if (conflict?.keyDigest === keyDigest) conflict.active = false
      throw Error('Request key already used')
    }
    if (previous && (proof.revision <= previous.proof.revision ||
        !isDeepStrictEqual(reference.parse(proof), reference.parse(previous.proof)))) {
      throw Error('Verify the original job and a newer proof revision')
    }
    this.#used.set(keyDigest, proof.jobId)
    this.#latest.set(proof.jobId, { proof, keyDigest, active: true })
  }

  matches(proof: SimulatedProof, key: string) {
    const current = this.#latest.get(proof.jobId)
    return typeof key === 'string' && current?.active === true && current.keyDigest === hash(key) &&
      isDeepStrictEqual(current.proof, proof)
  }

  isLatest(proof: SimulatedProof) {
    return isDeepStrictEqual(this.#latest.get(proof.jobId)?.proof,proof)
  }

  consume(proof: SimulatedProof) {
    const current = this.#latest.get(proof.jobId)
    if (!current?.active || !isDeepStrictEqual(current.proof, proof)) throw Error('Unverified or superseded request')
    current.active = false
  }
}

function draftFor(proof: SimulatedProof, issues: Issue[]): Draft {
  const lines = issues.map((item, index) =>
    `${index + 1}. Page ${item.page}, ${item.location} (severity ${item.severity}). ` +
    `Expected ${JSON.stringify(item.expected)}. Found ${JSON.stringify(item.actual)}.`)
  const body = [
    'Hello Redstone,', '',
    `Please hold production for job ${proof.jobId}. We found these differences in proof revision ${proof.revision}.`,
    '', ...lines, '', 'Please send a revised proof for review. This request does not authorize printing or mailing.',
  ].join('\n')
  return { body, sha256: hash(body) }
}

export class ProofReviewSimulation {
  readonly #approval: SimulatedApproval
  readonly #original: Uint8Array
  readonly #compare: Compare
  readonly #requests: SimulatedProofRequests
  readonly #reviews: Review[] = []
  readonly #communications: Communication[] = []
  readonly #events: Event[] = []
  readonly #holds = new Set<string>()
  #pending: Promise<void> = Promise.resolve()

  constructor(original: SimulatedApproval, originalPdf: Uint8Array, compare: Compare, requests: SimulatedProofRequests) {
    this.#approval = approval.parse(original)
    this.#original = new Uint8Array(originalPdf)
    if (!this.#original.length || hash(this.#original) !== this.#approval.originalSha256) {
      throw Error('Unverified customer proof')
    }
    this.#compare = compare
    this.#requests = requests
    this.#requests.startReview(this.#approval.jobId)
    this.#log(0, 'customer-proof-recorded', this.#approval)
  }

  #log(number: number, action: string, detail: unknown) {
    this.#events.push({ at: new Date().toISOString(), revision: number, action, detail: structuredClone(detail) })
  }

  get state() {
    const review = this.#reviews.at(-1)
    const last = this.#communications.at(-1)
    if (last && !last.receiptId) return 'awaiting-receipt'
    if (this.#holds.size) return 'held'
    if (last?.kind === 'would-approve') {
      return last.proof.revision === review?.proof.revision && this.#requests.isLatest(last.proof)
        ? 'simulated-approval-recorded' : 'held'
    }
    if (last && last.proof.revision === review?.proof.revision) return 'pre-print'
    return review?.disposition ?? 'awaiting-proof'
  }

  snapshot() {
    return structuredClone({
      state: this.state, approval: this.#approval, originalPdf: this.#original, reviews: this.#reviews,
      communications: this.#communications, holds: [...this.#holds], events: this.#events,
    })
  }

  async receive(input: SimulatedProof, pdf: Uint8Array, key: string) {
    const supplied = revision.safeParse(input)
    const bytes = new Uint8Array(pdf)
    if (!supplied.success || !this.#requests.matches(supplied.data, key) ||
        !isDeepStrictEqual(reference.parse(supplied.data), reference.parse(this.#approval)) ||
        !bytes.length || hash(bytes) !== supplied.data.proofSha256) {
      this.#holds.add('unverified-association')
      this.#log(0, 'unverified-association', null)
      throw Error('Cannot match supplier proof to the original approval')
    }
    const proof = supplied.data
    const prior = this.#reviews.at(-1)
    if (prior && proof.revision <= prior.proof.revision) {
      if (isDeepStrictEqual(proof, prior.proof)) return structuredClone(prior)
      if (this.#reviews.some(item => item.proof.revision === proof.revision)) this.#holds.add('revision-conflict')
      this.#log(proof.revision, 'stale-or-conflicting-proof', proof)
      throw Error('Stale or conflicting proof revision')
    }
    // Reserve the revision before awaiting the comparator. A slower result cannot replace a newer one.
    const review: Review = { proof, pdf: bytes, disposition: 'comparing', ...proofDifferences([], []) }
    this.#reviews.push(review)
    this.#log(proof.revision, 'proof-received', proof)
    // Resolve discrepancies in revision order, even when two callbacks arrive together.
    this.#pending = this.#pending.then(() => this.#evaluate(review))
    await this.#pending
    return structuredClone(review)
  }

  async #evaluate(review: Review) {
    const { proof, pdf } = review
    try {
      const raw = await this.#compare(this.#original.slice(), pdf.slice())
      const result = comparison.safeParse(raw)
      if (result.success) {
        const report = result.data
        review.comparison = report
        const worst = report.issues.reduce<ProofComparison['grade']>(
          (max, issue) => issue.severity > max ? issue.severity : max, 'A')
        const incomplete = report.issues.some(issue => issue.location === 'Page count' ||
          issue.location.endsWith(' box (pt)') || issue.location === 'Orientation')
        if (!incomplete && report.grade === worst && report.grade !== 'E' && report.originalSha256 === proof.originalSha256 &&
            report.proofSha256 === proof.proofSha256 && report.listRevision === proof.listRevision) {
          const corrections = report.issues.filter(issue => issue.severity === 'C' || issue.severity === 'D')
          const history = this.#reviews
            .filter(item => item.proof.revision < proof.revision &&
              (item.disposition === 'needs-corrections' || item.disposition === 'check-eligibility'))
            .map(item => item.comparison!.issues.filter(issue => issue.severity === 'C' || issue.severity === 'D'))
          Object.assign(review, proofDifferences(history, corrections))
          if (corrections.length) review.draft = draftFor(proof, corrections)
          review.disposition = corrections.length ? 'needs-corrections' : 'check-eligibility'
        }
      }
    } catch {
      this.#log(proof.revision, 'comparison-failed', null)
    }
    if (review.disposition === 'comparing') review.disposition = 'manual-review'
    this.#log(proof.revision, review.disposition, { comparison: review.comparison, draft: review.draft })
  }

  #current(latest: SimulatedProof) {
    const review = this.#reviews.at(-1)
    if (!review || !isDeepStrictEqual(review.proof, revision.parse(latest))) throw Error('Verify latest proof revision')
    return review
  }

  #owner(reviewerId: string) {
    if (reviewerId !== this.#approval.reviewerId) throw Error('Owner review required')
  }

  hold(reviewerId: string, reason: string) {
    this.#owner(reviewerId)
    if (!reason.trim()) throw Error('Document the hold')
    this.#holds.add('owner-hold')
    this.#log(this.#reviews.at(-1)?.proof.revision ?? 0, 'owner-hold', { reviewerId, reason })
  }

  #correction(reviewerId: string, latest: SimulatedProof, draftSha256: string) {
    this.#owner(reviewerId)
    const review = this.#current(latest)
    if (review.disposition !== 'needs-corrections' || !review.draft || review.draft.sha256 !== draftSha256) {
      throw Error('Review the current correction draft')
    }
    if (this.#communications.some(item => item.proof.revision === latest.revision)) {
      throw Error('Correction already recorded')
    }
    return review
  }

  editCorrection(reviewerId: string, latest: SimulatedProof, draftSha256: string, body: string, changesApprovedContent: boolean) {
    const review = this.#correction(reviewerId, latest, draftSha256)
    if (!body.trim()) throw Error('Missing correction details')
    if (changesApprovedContent !== false) this.#holds.add('new-customer-approval-required')
    review.draft = { body, sha256: hash(body) }
    this.#log(latest.revision, 'draft-edited', { reviewerId, draft: review.draft, changesApprovedContent })
    return structuredClone(review.draft)
  }

  simulateOwnerApprovedCorrection(reviewerId: string, latest: SimulatedProof, draftSha256: string, reason: string) {
    const review = this.#correction(reviewerId, latest, draftSha256)
    if (!reason?.trim()) throw Error('Document the reason for denial')
    return this.#record('would-request-correction', review.proof, review.draft!.body, reviewerId, reason)
  }

  simulateApproval(current: SimulatedEligibility) {
    const review = this.#current(current.latest)
    const { proof } = review
    const checks = {
      simulationsEnabled: !this.#requests.approvalsStopped,
      customerApprovalValid: current.customerApprovalValid === true,
      paymentCaptured: current.paymentCaptured === true,
      productionEligible: current.productionEligible === true,
      cancellationRuledOut: current.cancelled === false,
      withoutProductionHold: current.productionHold === false,
    }
    this.#log(proof.revision, 'eligibility-checked', checks)
    if (review.disposition !== 'check-eligibility' || !Object.values(checks).every(Boolean)) {
      this.#log(proof.revision, 'approval-blocked', proof)
      throw Error('Proof or order is ineligible for simulated approval')
    }
    const body = `Simulation only. Would approve Redstone job ${proof.jobId}, proof revision ${proof.revision}, ` +
      `checksum ${proof.proofSha256}, for order ${proof.orderId} under customer approval ${proof.approvalRevision}.`
    return this.#record('would-approve', proof, body)
  }

  #record(kind: Communication['kind'], proof: SimulatedProof, body: string, reviewerId?: string, reason?: string) {
    if (this.#holds.size || this.#communications.some(item => !item.receiptId || item.kind === 'would-approve')) {
      throw Error('Hold this job for review. Do not repeat an uncertain or completed approval.')
    }
    // Consume before any simulated response. An unknown result must never free the request for retry.
    this.#requests.consume(proof)
    const communicationId = hash(JSON.stringify([kind, proof, body]))
    const record = { kind, proof, body, communicationId, reviewerId, reason }
    this.#communications.push(record)
    this.#log(proof.revision, kind, record)
    return structuredClone(record)
  }

  // A lost reply leaves the original communication pending. A receipt can only reconcile that exact attempt.
  confirmSimulatedReceipt(proof: SimulatedProof, communicationId: string, receiptId: string) {
    const record = this.#communications.find(item => item.communicationId === communicationId)
    if (!record || !isDeepStrictEqual(record.proof, revision.parse(proof)) || !id.safeParse(receiptId).success ||
        this.#communications.some(item => item !== record && item.receiptId === receiptId)) {
      throw Error('Unmatched simulated receipt')
    }
    if (record.receiptId === receiptId) return
    if (record.receiptId) {
      this.#holds.add('receipt-conflict')
      this.#log(proof.revision, 'receipt-conflict', { communicationId, receiptId })
      throw Error('Conflicting simulated receipt')
    }
    record.receiptId = receiptId
    this.#log(proof.revision, 'receipt-confirmed', { communicationId, receiptId })
  }
}
