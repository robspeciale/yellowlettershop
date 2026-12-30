// Fictional proofs only. Optional local history never restores an approval ticket.
import 'server-only'
import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { inspectDecisionGap, openCombinedHistory, ProofHistoryHold, type FictionalRestart } from './combined-history'
import { readReviewLog } from './combined-review-log'
import { batchDigest, pinBatchPages, type BatchPage, type PageProblem } from './combined-pages'
import { fictionalProofSource, FictionalProofBundle, FictionalProofKeys, type ProofBundleIdentity } from './proof-bundle'
import { pinPersonalizedMailing, type MailingSource } from './personalized-mailing'

export type CombinedDelivery = {
  pdf: Uint8Array
  manifest: {
    revision: number
    pdfSha256: string
    mailingRevision: string
    csv: string
    pages: BatchPage[]
  }
}

type Reason = ProofHistoryHold['reason'] | 'reference' | 'registration' | 'delivery' | 'manifest' | 'stale' | 'pdf' | 'approval'
const hold = (reason: Reason, compared = 0, problems: PageProblem[] = []) =>
  ({ status: 'held' as const, release: false as const, reason, compared, problems })
function failed(error: unknown, fallback: Reason) {
  return error instanceof ProofHistoryHold
    ? { ...hold(error.reason), staffReview: true as const }
    : hold(fallback)
}
const slot = 'combined'

export async function pinCombinedProof(input: MailingSource, keys = new FictionalProofKeys(), run?: FictionalRestart) {
  try {
    return await prepare(structuredClone(input), keys, run)
  } catch (error) { return failed(error, 'reference') }
}

export async function combinedReference(original: MailingSource) {
  const productId = original.artwork.design.designJson.formatId
  if (productId !== 'postcard_4x6' && productId !== 'letter_8_5x11') return hold('reference')
  const mailing = await pinPersonalizedMailing(original)
  if (mailing.status !== 'ready') return hold('reference')
  // Verify our regenerated designer output against the independent literal merge
  // before using it to pin the ordered pages. No delivery can provide this set.
  const approved = await mailing.render()
  const verified = mailing.verify(original, approved)
  if (verified.status !== 'matched') return hold('reference')
  const reference = await pinBatchPages(approved)
  const { tenantId, ownerId, orderId, jobId, listRevision } = original.identity
  const scope = { tenantId, ownerId, orderId, jobId, listRevision,
    productId,
    approvalRevision: verified.manifestSha256 }
  return { status: 'verified' as const, scope, approved, mailing, reference }
}

async function prepare(original: MailingSource, keys: FictionalProofKeys, run?: FictionalRestart) {
  const verified = await combinedReference(original)
  if (verified.status !== 'verified') return verified
  const { scope, approved, mailing, reference } = verified
  const book = new FictionalProofBundle(scope, [slot], keys)
  book.startReview()
  let history: ReturnType<typeof openCombinedHistory> | undefined
  if (run !== undefined) {
    try { history = openCombinedHistory(run, scope) }
    catch (error) {
      if (error instanceof ProofHistoryHold && error.reason === 'rollback') {
        // A recovered decision is terminal. Never hand out a new approval
        // method or change the original local events and checkpoints.
        try {
          const gap = inspectDecisionGap(run, scope)
          const log = readReviewLog(run.checkpointDirectory, gap.checkpoint)
          if (log.entries.at(-1)?.kind === 'recognized') {
            return { status: 'reconciled' as const, revision: gap.revision, release: false as const }
          }
        } catch { return failed(error, 'history') }
      }
      throw error
    }
  }
  let registered: ProofBundleIdentity | undefined
  let generation = 0
  let ticket: { identity: ProofBundleIdentity; comparisonId: string } | undefined

  const current = (source: MailingSource) => mailing.verify(source, approved).status === 'matched'

  function invalidate() {
    generation++
    ticket = undefined
    return generation
  }

  function finish(kind: 'reject' | 'consume', identity: ProofBundleIdentity) {
    registered = undefined
    invalidate()
    try {
      history?.finish(kind, identity)
      if (kind === 'consume') book.consume(identity)
      else if (book.isCurrent(identity)) book.confirmRejection(fictionalProofSource, identity)
      return null
    } catch (error) { return failed(error, 'approval') }
  }

  return {
    status: 'ready' as const, release: false as const,

    // Simulate a separate trusted supplier lookup. Registration immediately
    // cancels any in-flight review, even before the replacement PDF arrives.
    register(revision: number, key: string, pdfSha256: string) {
      invalidate()
      registered = undefined
      try {
        const identity = book.register({ ...scope, revision }, key, [{ slot, sha256: pdfSha256 }])
        history?.register(identity)
        registered = identity
        return { status: 'registered' as const, release: false as const }
      } catch (error) { return failed(error, 'registration') }
    },

    async compare(source: MailingSource, revision: number, key: string, delivery: CombinedDelivery) {
      const attempt = invalidate()
      if (!registered) return hold('registration')
      const expectedRegistration = registered
      let identity: ProofBundleIdentity
      try {
        history?.verify(expectedRegistration)
        if (!(delivery?.pdf instanceof Uint8Array) || delivery.pdf.length > 10 * 1024 * 1024) {
          throw Error('Invalid fictional delivery')
        }
        const admission = book.receive(fictionalProofSource, { ...scope, revision }, key,
          [{ slot, name: 'combined.pdf', bytes: Uint8Array.from(delivery.pdf) }])
        identity = admission.identity
      } catch (error) {
        if (error instanceof ProofHistoryHold) return failed(error, 'delivery')
        return finish('reject', expectedRegistration) ?? hold('delivery')
      }

      function reject(reason: Reason, compared = 0, problems: PageProblem[] = []) {
        // A delayed result must never reject or endorse the replacement.
        if (attempt !== generation || !book.isCurrent(identity)) return hold('stale')
        return finish('reject', identity) ?? hold(reason, compared, problems)
      }

      try {
        if (!book.isCurrent(identity) || !current(source)) return reject('stale')
        const [file] = book.files(identity)
        const expected = { revision, pdfSha256: file.sha256, mailingRevision: approved.revision,
          csv: approved.csv, pages: reference.pages }
        if (!isDeepStrictEqual(delivery.manifest, expected)) return reject('manifest')
        const result = await reference.compare(file.bytes)
        if (attempt !== generation || !book.isCurrent(identity) || !current(source)) return reject('stale')
        if (!result.matched) return reject('pdf', result.compared, result.problems)
        history?.verify(identity)
        ticket = { identity, comparisonId: randomUUID() }
        return { status: 'matched' as const, release: false as const, revision,
          compared: result.compared, comparisonId: ticket.comparisonId }
      } catch (error) {
        return error instanceof ProofHistoryHold ? failed(error, 'pdf') : reject('pdf')
      }
    },

    // This consumes only a local simulation ticket. It cannot record written
    // or portal approval, invoke the printer, or change payment state.
    simulateApproval(source: MailingSource, revision: number, key: string, comparisonId: string) {
      if (!ticket || ticket.comparisonId !== comparisonId || ticket.identity.revision !== revision ||
          typeof key !== 'string' || ticket.identity.keyDigest !== batchDigest(key) ||
          !book.isCurrent(ticket.identity)) return hold('approval')
      if (!current(source)) {
        return finish('reject', ticket.identity) ?? hold('stale')
      }
      const failure = finish('consume', ticket.identity)
      if (failure) return failure
      return { status: 'simulated-approval' as const, revision, release: false as const }
    },
  }
}
