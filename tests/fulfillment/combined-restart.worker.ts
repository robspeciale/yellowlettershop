// One application lifetime. Only synthetic test data crosses the process pipe.
import { strict as assert } from 'node:assert'
import { readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { deserialize, serialize } from 'node:v8'
import { register } from 'tsconfig-paths'
import type { CombinedDelivery } from '@/lib/fulfillment/combined-proof'
import type { MailingSource } from '@/lib/fulfillment/personalized-mailing'

export type Run = {
  directory: string
  checkpointDirectory: string
  backupDirectory?: string
  checkpointHash?: string
  approvalRevision?: string
  supplierReceipt?: {
    id: string; acceptedAt: number; keyDigest: string; revision: number; pdfSha256: string
    tenantId: string; ownerId: string; orderId: string; jobId: string; listRevision: string
    productId: string; approvalRevision: string; outcome: 'proof-approved'; production: 'held'; latest: true
  }
  proposal?: string
  observation?: string
  rollbackHolds?: number
  kind: 'letter' | 'postcard'
  snapshot?: { source: MailingSource; packet: CombinedDelivery }
  previous?: string
  decisions: number
}
export type Stage = 'compare' | 'supersede' | 'reject' | 'correct' | 'approve' | 'replay' | 'restore' | 'retry' | 'review' | 'interrupt' | 'resolve' | 'recognized'

let network = 0
global.fetch = async () => { network++; throw Error('Offline only') }
register({ baseUrl: process.cwd(), paths: {
  '@/*': ['./*'], 'server-only': ['node_modules/next/dist/compiled/server-only/empty.js'],
} })

function held(result: { status: string; release: boolean }) {
  assert.equal(result.status, 'held')
  assert.equal(result.release, false)
}

async function exercise(run: Run, stage: Stage, otherCheckpoint: string) {
  const { fictionalRun } = await import('./personalized-fixture')
  const { pinCombinedProof } = await import('@/lib/fulfillment/combined-proof')
  const { batchDigest, assembleFictionalBatch } = await import('@/lib/fulfillment/combined-pages')
  const { directory, checkpointDirectory, kind } = run
  const locations = { directory, checkpointDirectory }
  if (stage === 'compare') {
    const { source, output, mailing } = await fictionalRun(kind)
    const verified = mailing.verify(source, output)
    assert.equal(verified.status, 'matched')
    run.approvalRevision = verified.manifestSha256
    const { pdf, pages } = await assembleFictionalBatch(output)
    run.snapshot = { source, packet: { pdf, manifest: {
      revision: 1, pdfSha256: batchDigest(pdf), mailingRevision: output.revision, csv: output.csv, pages,
    } } }
  }
  assert.ok(run.snapshot)
  const { source, packet } = run.snapshot
  const digest = packet.manifest.pdfSha256
  assert.equal(batchDigest(packet.pdf), digest)
  const key = (n: number) => 'fictional-restart-' + kind + '-' + n
  const resume = (input = source) => pinCombinedProof(input, undefined, { ...locations, mode: 'resume' })
  if (stage === 'review' || stage === 'interrupt' || stage === 'resolve' || stage === 'recognized') {
    const { exerciseReview } = await import('./combined-review')
    await exerciseReview(run, stage, source, packet)
    return
  }
  if (run.backupDirectory) {
    const { exerciseRollback } = await import('./combined-rollback')
    await exerciseRollback(run, stage, source, packet, key(1))
    return
  }
  if (stage === 'approve') {
    // Same revision number is insufficient. Neither the key nor PDF may be
    // replaced during restart recovery, even if a full comparison is requested.
    for (const [requestKey, checksum] of [[key(9), digest], [key(3), batchDigest('another PDF')]]) {
      const conflict = await resume()
      assert.equal(conflict.status, 'ready')
      held(conflict.register(3, requestKey, checksum))
      held(await conflict.compare(source, 3, requestKey, { pdf: packet.pdf, manifest: { ...packet.manifest, revision: 3 } }))
    }
  }
  const review = stage === 'compare'
    ? await pinCombinedProof(source, undefined, { ...locations, mode: 'create' })
    : await resume()
  assert.equal(review.status, 'ready')
  assert.equal(review.release, false)
  const lookup = (revision: number) => review.register(revision, key(revision), digest)
  const submit = (revision: number) => review.compare(source, revision, key(revision),
    { pdf: packet.pdf, manifest: { ...packet.manifest, revision } })
  const decide = (revision: number, ticket = run.previous) => {
    assert.ok(ticket)
    return review.simulateApproval(source, revision, key(revision), ticket)
  }
  const compare = async (revision: number) => {
    const result = await submit(revision)
    assert.equal(result.status, 'matched')
    assert.equal(result.compared, kind === 'letter' ? 9 : 6)
    assert.equal(result.release, false)
    assert.notEqual(result.comparisonId, run.previous)
    return result.comparisonId
  }

  switch (stage) {
    case 'compare':
      assert.equal(lookup(1).status, 'registered')
      run.previous = await compare(1)
      break
    case 'supersede': {
      held(decide(1))
      assert.equal(lookup(1).status, 'registered')
      held(decide(1))
      const second = await compare(1)
      held(decide(1))
      // A newer revision supersedes this decision before replacement bytes arrive.
      assert.equal(lookup(2).status, 'registered')
      held(decide(1, second))
      run.previous = second
      break
    }
    case 'reject': {
      held(decide(1))
      held(lookup(1))
      held(await submit(1))
      assert.equal(lookup(2).status, 'registered')
      const wrong = structuredClone(packet)
      wrong.manifest.revision = 2
      wrong.manifest.pages.pop()
      const rejected = await review.compare(source, 2, key(2), wrong)
      held(rejected)
      assert.equal(rejected.status, 'held')
      assert.equal(rejected.reason, 'manifest')
      break
    }
    case 'correct': {
      held(lookup(2))
      held(await submit(2))
      assert.equal(lookup(3).status, 'registered')
      run.previous = await compare(3)
      // An old process that survived the restart cannot use its matched ticket.
      const replacement = await resume()
      assert.equal(replacement.status, 'ready')
      held(decide(3))
      break
    }
    case 'approve': {
      held(decide(3))
      assert.equal(lookup(3).status, 'registered')
      held(decide(3))
      const fresh = await compare(3)
      held(decide(3))
      const decision = decide(3, fresh)
      assert.deepEqual(decision, { status: 'simulated-approval', revision: 3, release: false })
      run.decisions++
      run.previous = fresh
      held(decide(3))
      break
    }
    case 'replay': {
      held(decide(3))
      held(lookup(3))
      held(await submit(3))
      held(decide(3))
      // Attempt to mint a new comparison with a consumed key under a higher revision.
      const reopened = await resume()
      assert.equal(reopened.status, 'ready')
      held(reopened.register(4, key(3), digest))
      held(await reopened.compare(source, 4, key(3), { pdf: packet.pdf, manifest: { ...packet.manifest, revision: 4 } }))
      held(await pinCombinedProof(source, undefined, { ...locations, mode: 'create' }))
      const other = structuredClone(source)
      other.identity.tenantId = source.identity.orderId
      held(await resume(other))
      const { checkCheckpointFaults, assertHold } = await import('./combined-rollback')
      assertHold(await pinCombinedProof(source, undefined,
        { directory, checkpointDirectory: otherCheckpoint, mode: 'resume' }), 'checkpoint')
      await checkCheckpointFaults(checkpointDirectory, resume)
      const history = join(directory, 'history')
      const names = readdirSync(history).sort()
      const log = names.map(name => readFileSync(join(history, name), 'utf8')).join('\n')
      assert.equal(log.match(/"kind":"consume"/g)?.length, 1)
      assert.ok(run.previous && !log.includes(run.previous))
      assert.ok(!log.includes(source.identity.orderId))
      assert.doesNotMatch(log, /fictional-restart|Avery|TEST ST|02108|@|%PDF/)
      // Only disturb this disposable run. No new history may replace missing evidence.
      renameSync(history, join(directory, 'absent'))
      assertHold(await resume(), 'history')
      renameSync(join(directory, 'absent'), history)
      const last = join(history, names[names.length - 1])
      const seal = readFileSync(last)
      writeFileSync(last, 'broken')
      assertHold(await resume(), 'history')
      writeFileSync(last, seal)
      writeFileSync(join(history, '00000099.seal'), 'interrupted', { flag: 'wx' })
      assertHold(await resume(), 'history')
      break
    }
    default: throw Error('Unknown fictional restart step')
  }
}

async function main() {
  const { pilotValidationPolicy } = await import('@/lib/orders/pilot-validation')
  const { approvedProducts } = await import('@/lib/orders/production-check')
  const { proofPreparationVerified } = await import('@/lib/fulfillment/proof-preparation')
  const { stage, runs } = deserialize(readFileSync(0)) as { stage: Stage; runs: Run[] }
  assert.equal(runs.length, 2)
  for (const [index, run] of runs.entries()) await exercise(run, stage, runs[1 - index].checkpointDirectory)
  const { pilotOpen, paidValidation, freeMonthStarted } = pilotValidationPolicy
  assert.deepEqual([pilotOpen, paidValidation, freeMonthStarted], [false, false, false])
  assert.equal(approvedProducts.length, 0)
  assert.equal(proofPreparationVerified(), false)
  assert.equal(network, 0)
  process.stdout.write(serialize({ pid: process.pid, stage, runs }))
}

void main().catch(error => { console.error(error); process.exitCode = 1 })
