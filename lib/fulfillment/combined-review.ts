// Local two-person reconciliation only. No supplier client, release, payment,
// customer approval or printer decision capability is present here.
import 'server-only'
import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { inspectDecisionGap, type FictionalRestart } from './combined-history'
import { batchDigest } from './combined-pages'
import { combinedReference } from './combined-proof'
import { fresh, readReviewLog, requireReview } from './combined-review-log'
import type { MailingSource } from './personalized-mailing'

const uuid = z.string().uuid()
const sha = z.string().regex(/^[a-f0-9]{64}$/)
const stamp = z.number().int().safe().positive()
const receipt = z.object({
  id: uuid, acceptedAt: stamp, tenantId: uuid, ownerId: uuid, orderId: uuid, jobId: uuid,
  productId: z.enum(['letter_8_5x11', 'postcard_4x6']), listRevision: sha, approvalRevision: sha,
  revision: z.number().int().positive().safe(), keyDigest: sha, pdfSha256: sha,
  outcome: z.literal('proof-approved'), production: z.literal('held'), latest: z.literal(true),
}).strict()
const observation = z.object({ id: uuid, observedAt: stamp, matches: z.array(receipt).length(1) }).strict()
const hash = (value: unknown) => batchDigest(JSON.stringify(value))
const hold = () => ({ status: 'held' as const, release: false as const, staffReview: true as const })

// Only the synthetic server harness supplies these trusted adapters. Staff
// requests contain a session and a proposal reference, never a role or receipt.
export type FictionalReviewAuthority = {
  now(): number
  staff(): readonly { session: symbol; userId: string; tenantId: string; role: string }[]
  lookup(): unknown
  afterSpend?(): void
}

export async function openCombinedReview(source: MailingSource, storage: FictionalRestart, authority: FictionalReviewAuthority) {
  try {
    const run = structuredClone(storage)
    const original = structuredClone(source)
    const verified = await combinedReference(original)
    requireReview(verified.status === 'verified')
    const { scope, approved, mailing, reference } = verified
    const gap = inspectDecisionGap(run, scope)
    const { checkpoint, revision, keyDigest, manifestDigest } = gap
    const pdfSha256 = reference.fileHash
    requireReview(manifestDigest === hash([['combined', pdfSha256]]))
    const expected = { ...scope, revision, keyDigest, pdfSha256,
      outcome: 'proof-approved', production: 'held', latest: true }

    function authorized() {
      const staff = authority.staff().filter(row => row.tenantId === scope.tenantId &&
        (row.role === 'admin' || row.role === 'super_admin'))
      return staff.map(row => ({
        session: row.session,
        actor: hash([scope.tenantId, uuid.parse(row.userId).toLowerCase()]),
      }))
    }

    function reviewer(session: unknown) {
      const matches = authorized().filter(row => row.session === session)
      requireReview(typeof session === 'symbol' && matches.length === 1)
      return matches[0].actor
    }

    function current() {
      requireReview(mailing.verify(source, approved).status === 'matched')
      requireReview(isDeepStrictEqual(inspectDecisionGap(run, scope), gap))
      return readReviewLog(run.checkpointDirectory, checkpoint)
    }

    function observe() {
      const start = stamp.parse(authority.now())
      const item = observation.parse(authority.lookup())
      const at = stamp.parse(authority.now())
      requireReview(item.observedAt >= start && fresh(item.observedAt, at))
      const { id, acceptedAt, ...facts } = item.matches[0]
      requireReview(acceptedAt <= item.observedAt && isDeepStrictEqual(facts, expected))
      return { evidence: hash(item.id.toLowerCase()), receipt: hash([id.toLowerCase(), acceptedAt, facts]),
        observedAt: item.observedAt, at }
    }

    current()
    return {
      status: 'ready' as const, release: false as const,
      timeline(session: unknown) {
        try {
          reviewer(session)
          const { entries } = current()
          const last = entries.at(-1)
          const status = !last ? 'review-required' : last.kind === 'recognized' ? 'reconciled' :
            last.kind === 'spent' ? 'interrupted' :
              fresh(last.observedAt, authority.now()) ? 'awaiting-second-reviewer' : 'expired'
          return { status, release: false as const, revision, events: entries.map(item => ({
            action: item.kind, time: item.at,
            ...(item.kind !== 'recognized' && { observationTime: item.observedAt }),
          })) }
        } catch { return hold() }
      },

      propose(session: unknown) {
        try {
          const actor = reviewer(session)
          const log = current()
          const last = log.entries.at(-1)
          requireReview(!last || last.kind === 'spent' ||
            (last.kind === 'proposed' && !fresh(last.observedAt, authority.now())))
          const evidence = observe()
          requireReview(current().head === log.head && actor === reviewer(session))
          const proposalId = randomUUID()
          const next = log.append({ kind: 'proposed', proposal: hash(proposalId), reviewer: actor, ...evidence })
          requireReview(current().head === next)
          return { status: 'awaiting-second-reviewer' as const, proposalId, release: false as const }
        } catch { return hold() }
      },

      confirm(session: unknown, proposalId: unknown) {
        try {
          const actor = reviewer(session)
          const log = current()
          const proposal = hash(uuid.parse(proposalId))
          const first = log.entries.at(-1)
          requireReview(first?.kind === 'proposed' && first.proposal === proposal &&
            first.reviewer !== actor && fresh(first.observedAt, authority.now()))
          const evidence = observe()
          const bothActive = () => reviewer(session) === actor &&
            authorized().some(row => row.actor === first.reviewer)
          requireReview(bothActive() && current().head === log.head)
          const spent = log.append({ kind: 'spent', proposal, reviewer: actor, ...evidence })
          // A process loss after this durable claim burns the staff request.
          // Neither the old ticket nor either old observation can complete it.
          authority.afterSpend?.()
          const pending = current()
          const at = stamp.parse(authority.now())
          requireReview(pending.head === spent && bothActive() &&
            fresh(first.observedAt, at) && fresh(evidence.observedAt, at))
          const next = pending.append({ kind: 'recognized', proposal, at })
          requireReview(current().head === next)
          return { status: 'reconciled' as const, revision, release: false as const }
        } catch { return hold() }
      },
    }
  } catch { return hold() }
}
