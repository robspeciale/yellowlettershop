import { strict as assert } from 'node:assert'
import { lstatSync, readdirSync, realpathSync, renameSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, resolve } from 'node:path'

// A busy Windows test directory can transiently reject a rename immediately
// after its children close. Only repeat the fixture move. Never repeat a
// proof, reservation, decision or checkpoint operation.
const waitMs = [15, 35, 75, 150, 300]
const pause = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)

function root(path: string) {
  assert.equal(path, resolve(path))
  assert.equal(dirname(path), resolve(tmpdir()))
  const stat = lstatSync(path, { bigint: true })
  assert.ok(stat.isDirectory())
  assert.equal(dirname(realpathSync(path)), realpathSync(tmpdir()))
  return [stat.dev, stat.ino, stat.birthtimeNs]
}

function snapshot(path: string): unknown[] {
  const stat = lstatSync(path, { bigint: true })
  const info = [stat.dev, stat.ino, stat.birthtimeNs, stat.mtimeNs, stat.size]
  if (stat.isFile() && stat.nlink === BigInt(1)) return info
  assert.ok(stat.isDirectory())
  return [info, ...readdirSync(path).sort().map(name => [name, snapshot(resolve(path, name))])]
}

type Move = (from: string, to: string) => void

export function moveRestoreFixture(from: string, to: string, move: Move = renameSync,
  platform = process.platform, wait: (ms: number) => void = pause) {
  const parent = dirname(to)
  assert.equal(to, resolve(to))
  const proof = /^yls-proof-restart-[a-zA-Z0-9]{6}$/.test(basename(from))
  if (proof) {
    assert.match(basename(parent), /^yls-proof-backup-[a-zA-Z0-9]{6}$/)
    assert.match(basename(to), /^(once-reconciled|after-approval|first-restored)$/)
  } else {
    assert.match(basename(from), /^yls-batch-(acceptance-)?[a-f0-9]{24}$/)
    assert.match(basename(parent), /^yls-batch-backup-[a-zA-Z0-9]{6}$/)
    assert.match(basename(to), /^(offline|offline-acceptance|restored-app|restored-acceptance)$/)
  }
  const original = root(from)
  const backup = root(parent)
  const before = snapshot(from)
  for (let i = 0; ; i++) {
    if (i) {
      assert.deepEqual(root(from), original)
      assert.deepEqual(root(parent), backup)
      assert.deepEqual(snapshot(from), before)
    }
    assert.equal(lstatSync(to, { throwIfNoEntry: false }), undefined)
    try {
      move(from, to)
      break
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (platform !== 'win32' || (code !== 'EPERM' && code !== 'EBUSY') || i >= waitMs.length) throw error
      wait(waitMs[i])
    }
  }
  const moved = lstatSync(to, { bigint: true })
  assert.ok(moved.isDirectory())
  assert.deepEqual([moved.dev, moved.ino, moved.birthtimeNs], original)
  assert.equal(lstatSync(from, { throwIfNoEntry: false }), undefined)
}
