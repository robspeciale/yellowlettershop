import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { deserialize, serialize } from 'node:v8'
import { describe, it } from 'mocha'
import type { Run, Stage } from './combined-restart.worker'

const stages: Stage[] = ['compare', 'supersede', 'reject', 'correct', 'approve', 'replay']

function restart(rollback = false, staff = false) {
  const steps: Stage[] = staff ? ['compare', 'review', 'interrupt', 'resolve', 'recognized']
    : rollback ? ['compare', 'restore', 'retry'] : stages
  const temp = resolve(tmpdir())
  const roots: string[] = []
  const pids = new Set<number>()
  const scratch = (type: 'restart' | 'checkpoint' | 'backup') => {
    const path = mkdtempSync(join(temp, 'yls-proof-' + type + '-'))
    roots.push(path)
    return path
  }
  try {
    let runs: Run[] = (['letter', 'postcard'] as const).map(kind => ({
      kind, directory: scratch('restart'), checkpointDirectory: scratch('checkpoint'),
      backupDirectory: rollback ? scratch('backup') : undefined, decisions: 0,
    }))
    for (const stage of steps) {
      const bytes = execFileSync(process.execPath, [
        '-r', './tests/setup/register.js', 'tests/fulfillment/combined-restart.worker.ts',
      ], { input: serialize({ stage, runs }), stdio: 'pipe', windowsHide: true, timeout: 90000, maxBuffer: 4_194_304 })
      const response = deserialize(bytes) as { pid: number; stage: Stage; runs: Run[] }
      assert.equal(response.stage, stage)
      assert.notEqual(response.pid, process.pid)
      assert.equal(pids.has(response.pid), false)
      pids.add(response.pid)
      assert.equal(response.runs.length, 2)
      for (const [i, current] of response.runs.entries()) {
        assert.equal(current.kind, runs[i].kind)
        assert.equal(current.directory, runs[i].directory)
        assert.equal(current.checkpointDirectory, runs[i].checkpointDirectory)
        assert.equal(current.backupDirectory, runs[i].backupDirectory)
        if (stage !== 'compare') assert.deepEqual(current.snapshot, runs[i].snapshot)
        assert.equal(current.decisions, rollback || stage === 'approve' || stage === 'replay' ? 1 : 0)
        if (rollback) assert.equal(current.rollbackHolds, staff ? 1 : steps.indexOf(stage) + 1)
        if (staff && stage !== 'compare') assert.deepEqual(current.supplierReceipt, runs[i].supplierReceipt)
      }
      runs = response.runs
    }
    assert.equal(pids.size, steps.length)
  } finally {
    for (const root of roots) {
      assert.equal(dirname(resolve(root)), temp)
      assert.match(basename(root), /^yls-proof-(restart|checkpoint|backup)-[a-zA-Z0-9]{6}$/)
      rmSync(root, { recursive: true })
      assert.equal(existsSync(root), false)
    }
  }
  if (staff) {
    console.log('Both original decisions recognized across five processes. No new proof approvals. Test records removed.')
    return
  }
  if (rollback) {
    console.log('Two pre-approval backups restored. Both open sessions and four fresh review attempts held. Two total decisions. Test records removed.')
    return
  }
  console.log('6 separate processes. Both batches required fresh review. Two decisions total. Replay blocked. Test records removed.')
}

if (require.main === module) restart(process.argv.includes('--rollback') || process.argv.includes('--review'), process.argv.includes('--review'))
else describe('Combined proof restart recovery', () => {
  it('holds stale, rejected and consumed revisions across five restarts with identical PDF bytes', function () {
    this.timeout(550000)
    restart()
  })
  it('holds intact pre-approval restores against independent checkpoints in open and restarted sessions', function () {
    this.timeout(280000)
    restart(true)
  })
  it('requires two independent staff and fresh evidence to recognize the original approvals after interruption', function () {
    this.timeout(460000)
    restart(true, true)
  })
})
