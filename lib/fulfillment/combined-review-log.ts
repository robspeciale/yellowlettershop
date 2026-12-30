// Fictional, server-only audit. Keep identifying data, proof bytes, decision
// keys and reusable review tokens out of the recovery history.
import 'server-only'
import { createHmac, randomBytes } from 'node:crypto'
import { closeSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { z } from 'zod'

const sha = z.string().regex(/^[a-f0-9]{64}$/)
const stamp = z.number().int().positive().safe()
const observation = z.object({
  kind: z.enum(['proposed', 'spent']), at: stamp, proposal: sha, receipt: sha,
  reviewer: sha, evidence: sha, observedAt: stamp,
}).strict()
const action = z.union([observation,
  z.object({ kind: z.literal('recognized'), at: stamp, proposal: sha }).strict(),
])
const stored = z.object({ action, seal: sha }).strict()
export type ReviewAction = z.infer<typeof action>

// Same five-minute presentation window as the existing fictional staff drills.
export function fresh(at: number, now: number) {
  return Number.isSafeInteger(now) && at <= now && now - at < 300_000
}

export function requireReview(ok: unknown): asserts ok {
  if (!ok) throw Error('Staff proof review required')
}

function folder(directory: string) {
  requireReview(resolve(directory) === directory && dirname(directory) === resolve(tmpdir()) &&
    /^yls-proof-checkpoint-[a-zA-Z0-9]{6}$/.test(basename(directory)) && lstatSync(directory).isDirectory())
  return join(directory, 'proof-review')
}

function write(path: string, text: string) {
  const file = openSync(path, 'wx', 0o600)
  try { writeFileSync(file, text); fsyncSync(file) } finally { closeSync(file) }
}

function read(path: string) {
  const info = lstatSync(path)
  requireReview(info.isFile() && info.nlink === 1 && info.size > 0 && info.size <= 2048)
  return readFileSync(path, 'utf8')
}

export function initializeReviewLog(directory: string) {
  const root = folder(directory)
  mkdirSync(root, { mode: 0o700 })
  mkdirSync(join(directory, 'review-claims'), { mode: 0o700 })
  write(join(root, 'authority'), randomBytes(32).toString('hex'))
}

function validate(entries: ReviewAction[], next: ReviewAction) {
  const last = entries.at(-1)
  requireReview(!last || (last.kind !== 'recognized' && next.at >= last.at))
  if (next.kind === 'recognized') {
    requireReview(last?.kind === 'spent' && next.proposal === last.proposal && fresh(last.at, next.at))
    return
  }
  requireReview(fresh(next.observedAt, next.at) && (!last || next.observedAt >= last.at))
  for (const prior of entries) {
    requireReview(prior.kind !== 'recognized' && prior.evidence !== next.evidence && prior.receipt === next.receipt)
    if (next.kind === 'proposed') requireReview(prior.proposal !== next.proposal)
  }
  if (next.kind === 'proposed') {
    requireReview(last?.kind !== 'proposed' || !fresh(last.observedAt, next.at))
  } else {
    requireReview(last?.kind === 'proposed' && next.proposal === last.proposal &&
      next.reviewer !== last.reviewer && fresh(last.observedAt, next.at))
  }
}

// Called only after verifying the live pairing of the local ledger and the
// independent checkpoint. Each action claims its slot exactly once.
export function readReviewLog(directory: string, checkpoint: string) {
  const root = folder(directory)
  const claims = join(directory, 'review-claims')
  requireReview(lstatSync(root).isDirectory() && lstatSync(claims).isDirectory())
  const key = sha.parse(read(join(root, 'authority')))
  const seal = (previous: string, item: ReviewAction) =>
    createHmac('sha256', key).update(JSON.stringify([previous, item])).digest('hex')
  const names = readdirSync(root).filter(name => name !== 'authority').sort()
  const reserved = readdirSync(claims).sort()
  requireReview(reserved.length === names.length)
  const slot = (index: number) => String(index).padStart(8, '0') + '.review'
  let head = sha.parse(checkpoint)
  const entries: ReviewAction[] = []
  for (const [i, name] of names.entries()) {
    requireReview(name === slot(i) && reserved[i] === name)
    const item = stored.parse(JSON.parse(read(join(root, name))))
    requireReview(item.seal === seal(head, item.action) && read(join(claims, name)) === item.seal)
    validate(entries, item.action)
    entries.push(item.action)
    head = item.seal
  }
  return {
    entries, head,
    append(input: ReviewAction) {
      const next = action.parse(input)
      validate(entries, next)
      const digest = seal(head, next)
      // Claim first. An interrupted append or a valid but older audit copy
      // must hold the review, even if every surviving entry still verifies.
      const name = slot(entries.length)
      write(join(claims, name), digest)
      write(join(root, name), JSON.stringify({ action: next, seal: digest }))
      return digest
    },
  }
}
