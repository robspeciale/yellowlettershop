// Temporary local history for fictional combined proofs only. A new process
// must reopen the same directory. Never treat a missing history as a new job.
import 'server-only'
import { createHash } from 'node:crypto'
import { closeSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { z } from 'zod'
import type { ProofBundleIdentity, ProofBundleScope } from './proof-bundle'
import { initializeReviewLog } from './combined-review-log'

export type FictionalRestart = { directory: string; checkpointDirectory: string; mode: 'create' | 'resume' }
export class ProofHistoryHold extends Error {
  constructor(readonly reason: 'rollback' | 'checkpoint' | 'history') {
    super('Hold the fictional proof for staff review')
  }
}
const hash = (value: string) => createHash('sha256').update(value).digest('hex')
const sha = z.string().regex(/^[a-f0-9]{64}$/)
const version = z.object({
  revision: z.number().int().safe().positive(), keyDigest: sha, manifestDigest: sha,
}).strict()
const event = z.union([
  z.object({ kind: z.literal('open') }).strict(),
  version.extend({ kind: z.enum(['register', 'reject', 'consume']) }).strict(),
])
type Change = z.infer<typeof event>
type Version = z.infer<typeof version>

function withHistory<T>(action: () => T): T {
  try { return action() }
  catch (error) {
    if (error instanceof ProofHistoryHold) throw error
    throw new ProofHistoryHold('history')
  }
}

function check(valid: unknown): asserts valid {
  if (!valid) throw new ProofHistoryHold('history')
}

function matches(a: Version, b: Version) {
  return a.revision === b.revision && a.keyDigest === b.keyDigest && a.manifestDigest === b.manifestDigest
}

function write(file: string, value: string) {
  const fd = openSync(file, 'wx', 0o600)
  try { writeFileSync(fd, value); fsyncSync(fd) } finally { closeSync(fd) }
}

function read(file: string) {
  const info = lstatSync(file)
  check(info.isFile() && info.nlink === 1 && info.size > 0 && info.size <= 1024)
  return readFileSync(file, 'utf8')
}

function fileName(sequence: number) {
  return String(sequence).padStart(8, '0')
}

const point = z.object({
  kind: z.enum(['open', 'register', 'reject', 'consume']), head: sha, digest: sha,
}).strict()

// The checkpoint root has a separate restore boundary. It cannot be inferred
// from, or initialized during recovery of, a restored application directory.
function independentHistory(run: FictionalRestart, origin: string) {
  const dir = run.checkpointDirectory
  function guarded<T>(action: () => T): T {
    try { return action() }
    catch (error) {
      if (error instanceof ProofHistoryHold && error.reason === 'rollback') throw error
      throw new ProofHistoryHold('checkpoint')
    }
  }
  const root = guarded(() => {
    check(dir === resolve(dir) && dirname(dir) === resolve(tmpdir()) &&
      /^yls-proof-checkpoint-[a-zA-Z0-9]{6}$/.test(basename(dir)) && lstatSync(dir).isDirectory())
    const points = join(dir, 'points')
    if (run.mode === 'create') {
      mkdirSync(points, { mode: 0o700 })
      initializeReviewLog(dir)
    }
    return points
  })
  const digest = (index: number, kind: Change['kind'], head: string) =>
    hash(JSON.stringify([origin, basename(dir), index, kind, head]))
  return {
    verify(expected: { kind: Change['kind']; head: string }[], inspect: boolean) {
      return guarded(() => {
        check(lstatSync(dir).isDirectory() && lstatSync(root).isDirectory())
        const names = readdirSync(root).sort()
        let missing: z.infer<typeof point> | undefined
        for (const [i, name] of names.entries()) {
          check(name === fileName(i) + '.point')
          const item = point.parse(JSON.parse(read(join(root, name))))
          check(item.digest === digest(i, item.kind, item.head))
          if (i < expected.length) check(item.head === expected[i].head && item.kind === expected[i].kind)
          else missing = item
        }
        // Only classify a fully verified, strict prefix as a rollback. A
        // partial write between stores is equally unsafe and needs review.
        if (inspect && names.length === expected.length + 1 && missing?.kind === 'consume') return missing
        if (names.length > expected.length) throw new ProofHistoryHold('rollback')
        check(names.length === expected.length)
      })
    },
    advance(index: number, kind: Change['kind'], head: string) {
      guarded(() => {
        check(lstatSync(dir).isDirectory() && lstatSync(root).isDirectory())
        write(join(root, fileName(index) + '.point'), JSON.stringify({ kind, head, digest: digest(index, kind, head) }))
      })
    },
  }
}

// The original approved manifest binds the exact source, file digests and
// ordered recipients. Persist no raw job IDs, names, list, PDF, key or ticket.
export function openCombinedHistory(run: FictionalRestart, scope: ProofBundleScope) {
  return withHistory(() => startHistory(run, scope))
}

function storage(run: FictionalRestart, scope: ProofBundleScope) {
  const { directory, mode } = run
  check(directory === resolve(directory) && dirname(directory) === resolve(tmpdir()) &&
    /^yls-proof-restart-[a-zA-Z0-9]{6}$/.test(basename(directory)) &&
    lstatSync(directory).isDirectory() && (mode === 'create' || mode === 'resume'))
  const root = join(directory, 'history')
  if (mode === 'create') check(!lstatSync(root, { throwIfNoEntry: false }))
  const origin = hash(JSON.stringify(['combined-v2', basename(directory), scope.tenantId, scope.ownerId,
    scope.orderId, scope.jobId, scope.productId, scope.listRevision, scope.approvalRevision]))
  const checkpoint = independentHistory(run, origin)
  if (mode === 'create') mkdirSync(root, { mode: 0o700 })

  function replay(inspect = false) {
    check(lstatSync(directory).isDirectory() && lstatSync(root).isDirectory())
    const files = readdirSync(root).sort()
    check(files.length % 2 === 0)
    const used = new Set<string>()
    let last: Version | undefined
    let pending = false
    const points: { kind: Change['kind']; head: string }[] = []
    let head = origin
    for (let index = 0; index < files.length; index += 2) {
      const slot = fileName(index / 2)
      check(files[index] === slot + '.event' && files[index + 1] === slot + '.seal')
      const record = read(join(root, files[index]))
      head = hash(head + record)
      check(read(join(root, files[index + 1])) === head)
      const item = event.parse(JSON.parse(record))
      points.push({ kind: item.kind, head })
      if (index === 0) check(item.kind === 'open')
      if (item.kind === 'open') continue
      if (item.kind === 'register') {
        check((!last || item.revision > last.revision) && !used.has(item.keyDigest))
        used.add(item.keyDigest)
        last = item
        pending = true
      } else {
        check(last && pending && matches(last, item))
        pending = false
      }
    }
    const missing = checkpoint.verify(points, inspect)
    return { count: files.length / 2, last, pending, used, head, missing }
  }
  return { replay, root, checkpoint }
}

// Read only. The checkpoint must identify exactly one missing final decision
// for the pending registration. A longer or different gap needs investigation.
export function inspectDecisionGap(run: FictionalRestart, scope: ProofBundleScope) {
  return withHistory(() => {
    check(run.mode === 'resume')
    const { last, pending, head, missing } = storage(run, scope).replay(true)
    check(last && pending && missing)
    const { revision, keyDigest, manifestDigest } = last
    const record = event.parse({ kind: 'consume', revision, keyDigest, manifestDigest })
    check(hash(head + JSON.stringify(record)) === missing.head)
    return { revision, keyDigest, manifestDigest, checkpoint: missing.digest }
  })
}

function startHistory(run: FictionalRestart, scope: ProofBundleScope) {
  const { mode } = run
  const { replay, root, checkpoint } = storage(run, scope)
  const initial = replay()
  check(mode === 'create' ? initial.count === 0 : initial.count > 0)
  let head = initial.head
  function latest() {
    const state = withHistory(replay)
    check(state.head === head)
    return state
  }
  function append(state: ReturnType<typeof replay>, change: Change) {
    const record = JSON.stringify(event.parse(change))
    const next = hash(state.head + record)
    const slot = join(root, fileName(state.count))
    // Claim the independent slot first. A competing writer cannot reuse it,
    // and interruption between writes leaves a detectable disagreement.
    checkpoint.advance(state.count, change.kind, next)
    withHistory(() => {
      write(slot + '.seal', next)
      write(slot + '.event', record)
      check(replay().head === next)
    })
    head = next
  }
  append(initial, { kind: 'open' })

  function pending(identity: ProofBundleIdentity) {
    const state = latest()
    check(state.last && state.pending && matches(state.last, identity))
    return state
  }
  return {
    register({ revision, keyDigest, manifestDigest }: ProofBundleIdentity) {
      const state = latest()
      const candidate = { revision, keyDigest, manifestDigest }
      if (state.last && matches(state.last, candidate)) {
        check(state.pending)
        return
      }
      check((!state.last || revision > state.last.revision) && !state.used.has(keyDigest))
      append(state, { kind: 'register', ...candidate })
    },
    verify(identity: ProofBundleIdentity) { pending(identity) },
    finish(kind: 'reject' | 'consume', identity: ProofBundleIdentity) {
      const { revision, keyDigest, manifestDigest } = identity
      append(pending(identity), { kind, revision, keyDigest, manifestDigest })
    },
  }
}
