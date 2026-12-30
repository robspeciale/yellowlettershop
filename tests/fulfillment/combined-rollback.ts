import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { cpSync, lstatSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { moveRestoreFixture } from '../setup/restore-directory'
import { batchDigest } from '@/lib/fulfillment/combined-pages'
import { pinCombinedProof, type CombinedDelivery } from '@/lib/fulfillment/combined-proof'
import type { MailingSource } from '@/lib/fulfillment/personalized-mailing'
import type { Run, Stage } from './combined-restart.worker'

export function assertHold(result: unknown, reason: 'rollback' | 'checkpoint' | 'history') {
  assert.deepEqual(result, { status: 'held', reason, release: false, compared: 0, problems: [], staffReview: true })
}

function contents(folder: string) {
  assert.ok(lstatSync(folder).isDirectory())
  return readdirSync(folder).sort().map(name => {
    const file = join(folder, name)
    assert.ok(lstatSync(file).isFile())
    return [name, readFileSync(file, 'utf8')]
  })
}

function countConsumptions(folder: string) {
  return contents(folder).filter(([, value]) => value.includes('"kind":"consume"')).length
}

function checkRoot(path: string, prefix: string) {
  assert.equal(dirname(resolve(path)), resolve(tmpdir()))
  assert.equal(resolve(path), path)
  assert.ok(basename(path).startsWith('yls-proof-' + prefix + '-'))
  assert.ok(lstatSync(path).isDirectory())
}

// Restore the very same pre-approval snapshot again after staff recovery.
// The independent checkpoint, review claims and log must survive unchanged.
export function repeatRestore(run: Run) {
  const { backupDirectory, directory } = run
  assert.ok(backupDirectory)
  checkRoot(directory, 'restart')
  checkRoot(backupDirectory, 'backup')
  const pending = join(backupDirectory, 'before-approval')
  assert.ok(lstatSync(pending).isDirectory())
  const previous = contents(join(directory, 'history'))
  moveRestoreFixture(directory, join(backupDirectory, 'once-reconciled'))
  cpSync(pending, directory, { recursive: true, errorOnExist: true, force: false })
  assert.deepEqual(contents(join(directory, 'history')), previous)
}

export async function exerciseRollback(
  run: Run, stage: Stage, source: MailingSource, packet: CombinedDelivery, key: string,
) {
  const { directory, checkpointDirectory, backupDirectory } = run
  assert.ok(backupDirectory)
  checkRoot(directory, 'restart')
  checkRoot(checkpointDirectory, 'checkpoint')
  checkRoot(backupDirectory, 'backup')
  const history = join(directory, 'history')
  const points = join(checkpointDirectory, 'points')
  const first = join(backupDirectory, 'first-session')
  const pending = join(backupDirectory, 'before-approval')
  const consumed = join(backupDirectory, 'after-approval')
  const open = (mode: 'create' | 'resume') =>
    pinCombinedProof(source, undefined, { directory, checkpointDirectory, mode })
  const published = () => batchDigest(JSON.stringify(contents(points)))
  const compare = async (mode: 'create' | 'resume') => {
    const review = await open(mode)
    assert.equal(review.status, 'ready')
    assert.equal(review.register(1, key, packet.manifest.pdfSha256).status, 'registered')
    const result = await review.compare(source, 1, key, packet)
    assert.equal(result.status, 'matched')
    assert.equal(result.compared, run.kind === 'letter' ? 9 : 6)
    assert.equal(result.release, false)
    return () => review.simulateApproval(source, 1, key, result.comparisonId)
  }

  if (stage === 'compare') {
    // Retain a genuine session ticket to exercise the final consumption guard
    // even if the restored local log exactly matches that session's old head.
    const staleDecision = await compare('create')
    cpSync(directory, first, { recursive: true, errorOnExist: true, force: false })
    const approve = await compare('resume')
    cpSync(directory, pending, { recursive: true, errorOnExist: true, force: false })
    assert.equal(countConsumptions(history), 0)
    assert.equal(countConsumptions(points), 0)
    const before = published()
    assert.deepEqual(approve(), { status: 'simulated-approval', revision: 1, release: false })
    // The fictional supplier records a receipt at decision time. Preserve it
    // in the harness independently of the app snapshot and checkpoint.
    assert.ok(run.approvalRevision)
    const { tenantId, ownerId, orderId, jobId, listRevision } = source.identity
    const productId = source.artwork.design.designJson.formatId
    assert.ok(productId === 'letter_8_5x11' || productId === 'postcard_4x6')
    run.supplierReceipt = {
      id: randomUUID(), acceptedAt: Date.now(), keyDigest: batchDigest(key),
      tenantId, ownerId, orderId, jobId, listRevision, approvalRevision: run.approvalRevision,
      productId, revision: packet.manifest.revision,
      pdfSha256: packet.manifest.pdfSha256, outcome: 'proof-approved', production: 'held', latest: true,
    }
    run.decisions++
    assert.equal(countConsumptions(history), 1)
    assert.equal(countConsumptions(points), 1)
    run.checkpointHash = published()
    assert.notEqual(before, run.checkpointHash)

    // Move only disposable application snapshots. The checkpoint is a separate
    // sibling directory and is never copied, moved or passed to the app as data.
    moveRestoreFixture(directory, consumed)
    cpSync(first, directory, { recursive: true, errorOnExist: true, force: false })
    assert.deepEqual(contents(history), contents(join(first, 'history')))
    assertHold(staleDecision(), 'rollback')
    assert.deepEqual(contents(history), contents(join(first, 'history')))
    moveRestoreFixture(directory, join(backupDirectory, 'first-restored'))
    cpSync(pending, directory, { recursive: true, errorOnExist: true, force: false })
  } else {
    assert.ok(stage === 'restore' || stage === 'retry')
    // No new session, lookup, comparison or decision may be issued on rollback.
    assertHold(await open('resume'), 'rollback')
    if (stage === 'retry') {
      const reset = await open('create')
      assert.equal(reset.status, 'held')
      assert.equal(reset.release, false)
    }
  }
  const baseline = contents(join(pending, 'history'))
  const after = contents(join(consumed, 'history'))
  assert.deepEqual(contents(history), baseline)
  assert.deepEqual(after.slice(0, -2), baseline)
  assert.equal(countConsumptions(history), 0)
  assert.equal(countConsumptions(join(consumed, 'history')), 1)
  assert.equal(countConsumptions(points), 1)
  assert.equal(published(), run.checkpointHash)
  assert.doesNotMatch(JSON.stringify(contents(points)), /fictional-restart|Avery|TEST ST|02108|@|%PDF/)
  run.rollbackHolds = (run.rollbackHolds ?? 0) + 1
}

// Test unavailable and invalid checkpoints on the ordinary restart controls.
// Do not damage either independent copy used for the intact rollback exercise.
export async function checkCheckpointFaults(checkpoint: string, resume: () => Promise<unknown>) {
  checkRoot(checkpoint, 'checkpoint')
  const points = join(checkpoint, 'points')
  const missing = join(checkpoint, 'missing')
  const original = contents(points)
  renameSync(points, missing)
  assertHold(await resume(), 'checkpoint')
  renameSync(missing, points)
  const [last, value] = original[original.length - 1]
  const file = join(points, last)
  renameSync(file, missing)
  assertHold(await resume(), 'checkpoint')
  renameSync(missing, file)
  writeFileSync(file, 'unreadable')
  assertHold(await resume(), 'checkpoint')
  writeFileSync(file, original[0][1])
  assertHold(await resume(), 'checkpoint')
  writeFileSync(file, value)
  assert.deepEqual(contents(points), original)
}
