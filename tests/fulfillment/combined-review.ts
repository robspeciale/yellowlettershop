import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { batchDigest } from '@/lib/fulfillment/combined-pages'
import { pinCombinedProof, type CombinedDelivery } from '@/lib/fulfillment/combined-proof'
import { openCombinedReview, type FictionalReviewAuthority } from '@/lib/fulfillment/combined-review'
import type { MailingSource } from '@/lib/fulfillment/personalized-mailing'
import type { Run } from './combined-restart.worker'
import { repeatRestore } from './combined-rollback'

const staffA = Symbol('reviewer A')
const staffB = Symbol('reviewer B')
const alias = Symbol('reviewer A second login')
const other = Symbol('other tenant')
const customer = Symbol('customer')
const firstId = '11111111-1111-4111-8111-111111111111'
const secondId = '22222222-2222-4222-8222-222222222222'

function held(result: unknown) {
  assert.deepEqual(result, { status: 'held', staffReview: true, release: false })
}

const lines = (folder: string) => readdirSync(folder).sort().map(name => [name, readFileSync(join(folder, name), 'utf8')])

export async function exerciseReview(
  run: Run, stage: 'review' | 'interrupt' | 'resolve' | 'recognized', source: MailingSource, packet: CombinedDelivery,
) {
  assert.ok(run.supplierReceipt && run.approvalRevision)
  const { directory, checkpointDirectory, supplierReceipt } = run
  const { tenantId, ownerId, jobId, orderId } = source.identity
  const locations = { directory, checkpointDirectory, mode: 'resume' } as const
  const receipt = supplierReceipt
  assert.equal(receipt.pdfSha256, batchDigest(packet.pdf))
  const history = join(directory, 'history')
  const points = join(checkpointDirectory, 'points')
  const log = join(checkpointDirectory, 'proof-review')
  const before = lines(history)
  const staff = [
    { session: staffA, userId: firstId, tenantId, role: 'admin' },
    { session: alias, userId: firstId, tenantId, role: 'super_admin' },
    { session: staffB, userId: secondId, tenantId, role: 'super_admin' },
    { session: other, userId: secondId, tenantId: jobId, role: 'admin' },
    { session: customer, userId: ownerId, tenantId, role: 'customer' },
  ]
  let now = supplierReceipt.acceptedAt + { review: 1000, interrupt: 400000, resolve: 410000, recognized: 900000 }[stage]
  let active = staff
  let readings = 0
  let failAfterSpend = false
  let observation = randomUUID() as string
  const valid = () => ({ id: observation, observedAt: now, matches: [receipt] })
  let fetchEvidence: () => unknown = valid
  const authority: FictionalReviewAuthority = {
    staff: () => active, now: () => now,
    lookup() { readings++; return fetchEvidence() },
    afterSpend() {
      if (failAfterSpend) throw Error('Simulated interruption after durable staff decision')
    },
  }
  const review = await openCombinedReview(source, locations, authority)
  assert.equal(review.status, 'ready')
  assert.equal(review.release, false)
  for (const denied of [null, 'admin', Symbol('reviewer A'), customer, other]) {
    held(review.propose(denied))
    held(review.confirm(denied, run.proposal))
    held(review.timeline(denied))
  }
  assert.equal(readings, 0)
  const status = () => review.timeline(staffA).status
  const view = async () => pinCombinedProof(source, undefined, locations)
  const propose = () => {
    const pending = review.propose(staffA)
    assert.equal(pending.status, 'awaiting-second-reviewer')
    assert.equal(pending.release, false)
    return pending.proposalId
  }

  if (stage === 'review') {
    assert.equal(status(), 'review-required')
    const wrongSource = structuredClone(source)
    wrongSource.identity.tenantId = jobId
    held(await openCombinedReview(wrongSource, locations, authority))
    for (const invalid of [
      null, {}, { ...valid(), matches: [] }, { ...valid(), matches: [receipt, receipt] },
      { ...valid(), observedAt: now - 1 }, { ...valid(), observedAt: now + 1 },
      ...Object.keys(receipt).map(key => ({ ...valid(), matches: [{ ...receipt, [key]: undefined }] })),
      ...[{ tenantId: jobId }, { ownerId: jobId }, { jobId: orderId }, { orderId: tenantId },
        { listRevision: batchDigest('other') }, { revision: 2 }, { latest: false },
        { pdfSha256: batchDigest('changed') }, { keyDigest: batchDigest('changed') },
        { approvalRevision: batchDigest('changed') }, { productId: 'unsupported' },
        { outcome: 'pending' }, { production: 'released' }, { acceptedAt: now + 1 },
      ].map(patch => ({ ...valid(), matches: [{ ...receipt, ...patch }] })),
    ]) {
      fetchEvidence = () => invalid
      held(review.propose(staffA))
    }
    fetchEvidence = valid
    assert.equal(status(), 'review-required')
    const pinned = source.identity.listRevision
    source.identity.listRevision = batchDigest('replacement')
    held(review.propose(staffA))
    held(review.timeline(staffA))
    source.identity.listRevision = pinned
    const expired = propose()
    held(review.propose(staffB))
    held(review.confirm(staffA, expired))
    held(review.confirm(alias, expired))
    held(review.confirm(staffB, expired)) // same observation
    observation = observation.toUpperCase()
    held(review.confirm(staffB, expired)) // same identity in different casing
    now += 300000
    assert.equal(status(), 'expired')
    held(review.confirm(staffB, expired))
    observation = randomUUID()
    run.proposal = propose()
    assert.notEqual(run.proposal, expired)
    held(review.confirm(staffB, expired))
    run.observation = observation
    observation = randomUUID()
    active = staff.filter(entry => entry.userId !== firstId)
    held(review.timeline(staffA))
    held(review.confirm(staffB, run.proposal))
    active = staff
    fetchEvidence = () => ({ ...valid(), matches: [{ ...receipt, id: randomUUID() }] })
    held(review.confirm(staffB, run.proposal))
    assert.equal(status(), 'awaiting-second-reviewer')
  } else if (stage === 'interrupt') {
    assert.equal(status(), 'awaiting-second-reviewer')
    assert.ok(run.proposal)
    failAfterSpend = true
    held(review.confirm(staffB, run.proposal))
    assert.equal(status(), 'interrupted')
    held(review.confirm(staffB, run.proposal))
    assert.equal((await view()).status, 'held')
    run.observation = observation
  } else if (stage === 'resolve') {
    assert.equal(status(), 'interrupted')
    assert.ok(run.proposal && run.observation)
    held(review.confirm(staffB, run.proposal))
    observation = run.observation
    held(review.propose(staffA))
    observation = randomUUID()
    const replacement = propose()
    assert.notEqual(replacement, run.proposal)
    held(review.confirm(staffB, run.proposal))
    held(review.confirm(alias, replacement))
    observation = randomUUID()
    // Deterministically interleave a second review during a supplier lookup.
    const competing = await openCombinedReview(source, locations, authority)
    assert.equal(competing.status, 'ready')
    fetchEvidence = () => {
      fetchEvidence = valid
      const winner = competing.confirm(staffB, replacement)
      assert.deepEqual(winner, { status: 'reconciled', revision: 1, release: false })
      observation = randomUUID()
      return valid()
    }
    held(review.confirm(staffB, replacement))
    held(review.confirm(staffB, replacement))
    assert.equal(status(), 'reconciled')
    run.proposal = replacement
  } else {
    const claims = join(checkpointDirectory, 'review-claims')
    const independent = [lines(points), lines(log), lines(claims)]
    repeatRestore(run)
    assert.deepEqual([lines(points), lines(log), lines(claims)], independent)
    const terminal = { status: 'reconciled', revision: 1, release: false }
    assert.deepEqual(await view(), terminal)
    assert.equal(status(), 'reconciled')
    held(review.confirm(staffB, run.proposal))
    held(review.propose(staffA))
    assert.equal(readings, 0)
    const timeline = review.timeline(staffB)
    assert.ok('events' in timeline)
    assert.deepEqual(timeline.events.map(e => e.action),
      ['proposed', 'proposed', 'spent', 'proposed', 'spent', 'recognized'])
    const text = JSON.stringify(timeline)
    for (const hidden of [firstId, secondId, orderId, receipt.id, receipt.keyDigest, run.proposal]) {
      assert.ok(hidden && !text.includes(hidden))
    }
    timeline.events.length = 0
    assert.equal(JSON.stringify(review.timeline(staffA)), text)
    const name = join(log, '00000005.review')
    const saved = readFileSync(name)
    const detached = join(checkpointDirectory, 'detached-last-event')
    renameSync(name, detached)
    held(review.timeline(staffA))
    held(review.propose(staffB))
    assert.equal((await view()).status, 'held')
    renameSync(detached, name)
    const claim = join(checkpointDirectory, 'review-claims', '00000005.review')
    renameSync(claim, detached)
    held(review.timeline(staffB))
    assert.equal((await view()).status, 'held')
    renameSync(detached, claim)
    writeFileSync(name, 'incomplete')
    held(review.timeline(staffB))
    assert.equal((await view()).status, 'held')
    writeFileSync(name, saved)
    assert.deepEqual(await view(), terminal)
    const persisted = JSON.stringify(lines(log).filter(([file]) => file.endsWith('.review')))
    assert.ok(!persisted.includes(receipt.id) && !persisted.includes(firstId))
    assert.doesNotMatch(persisted, /fictional-restart|Avery|TEST ST|02108|@|%PDF/)
  }
  assert.deepEqual(lines(history), before)
  assert.equal(batchDigest(JSON.stringify(lines(points))), run.checkpointHash)
  assert.equal(lines(points).filter(([, body]) => body.includes('"kind":"consume"')).length, 1)
  assert.equal(run.decisions, 1)
}
