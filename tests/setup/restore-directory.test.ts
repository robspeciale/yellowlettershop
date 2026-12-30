import { strict as assert } from 'node:assert'
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmdirSync, unlinkSync, writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { describe, it } from 'mocha'
import { moveRestoreFixture } from './restore-directory'

function exercise(test: (src: string, dst: string) => void) {
  const root = resolve(tmpdir())
  const from = mkdtempSync(join(root, 'yls-proof-restart-'))
  const backup = mkdtempSync(join(root, 'yls-proof-backup-'))
  const to = join(backup, 'first-restored')
  try {
    writeFileSync(join(from, 'record'), 'pending', { flag: 'wx' })
    test(from, to)
  } finally {
    for (const path of [from, to]) {
      if (!existsSync(path)) continue
      const record = join(path, 'record')
      if (existsSync(record)) unlinkSync(record)
      rmdirSync(path)
    }
    rmdirSync(backup)
  }
}
const problem = (code: string) => Object.assign(Error('temporary restore failure'), { code })

describe('Moving a disposable restore directory', () => {
  it('moves the same fixture exactly once after transient Windows errors', () => exercise((src, dst) => {
    let calls = 0
    const waits: number[] = []
    moveRestoreFixture(src, dst, (a, b) => {
      if (++calls === 1) throw problem('EPERM')
      if (calls === 2) throw problem('EBUSY')
      renameSync(a, b)
    }, 'win32', ms => waits.push(ms))
    assert.equal(calls, 3)
    assert.deepEqual(waits, [15, 35])
    assert.equal(readFileSync(join(dst, 'record'), 'utf8'), 'pending')
    assert.equal(existsSync(src), false)
  }))

  it('surfaces persistent errors and never repeats EACCES or a non-Windows error', () => {
    for (const [platform, code, expected] of [
      ['win32','EPERM',6], ['win32','EACCES',1], ['win32','EXDEV',1], ['linux','EPERM',1],
    ] as const) exercise((src, dst) => {
      let calls = 0
      const failure = problem(code)
      assert.throws(() => moveRestoreFixture(src, dst, () => {
        calls++
        throw failure
      }, platform, () => {}), error => error === failure)
      assert.equal(calls, expected)
      assert.equal(existsSync(dst), false)
    })
  })

  it('does not overwrite a new destination, change snapshots or repeat a completed move', () => {
    for (const change of ['destination', 'source', 'moved']) exercise((src, dst) => {
      let calls = 0
      assert.throws(() => moveRestoreFixture(src, dst, () => {
        calls++
        if (change === 'moved') renameSync(src, dst)
        throw problem('EBUSY')
      }, 'win32', () => {
        if (change === 'destination') mkdirSync(dst)
        if (change === 'source') writeFileSync(join(src, 'record'), 'changed backup')
      }))
      assert.equal(calls, 1)
      if (change === 'destination') assert.ok(existsSync(dst) && existsSync(src))
    })
  })

  it('allows only designated disposable application and acceptance directories', () => exercise((src, dst) => {
    let called = false
    const move = () => { called = true }
    assert.throws(() => moveRestoreFixture(src, dst + '-unknown', move))
    assert.throws(() => moveRestoreFixture(src + '.checkpoint', dst, move))
    assert.throws(() => moveRestoreFixture(join(src, 'record'), dst, move))
    assert.equal(called, false)
  }))
})
