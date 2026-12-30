import { createHash } from 'node:crypto'
import {
  closeSync, fsyncSync, lstatSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { z } from 'zod'
import { BillingBook, billingEvent } from './billing-reservation'
import { TransferBook, transferEvent } from './transfer-book'

const digest = z.string().regex(/^[a-f0-9]{64}$/)
const positive = z.number().int().safe().positive()
const uuid = z.string().uuid()

// No contact fields, list data, supplier identifier or reusable approval in the app's journal.
const entry = z.union([
  z.object({ type:z.literal('link'), ref:uuid, revision:positive }).strict(),
  z.object({ type:z.literal('disconnect'), key:uuid }).strict(),
  z.object({ type:z.literal('ack'), key:uuid }).strict(),
  billingEvent,
  transferEvent,
])
type Entry = z.infer<typeof entry>
const receipt = z.object({ previous:digest, scope:digest, event:entry }).strict()
const digestOf = (value:string) => createHash('sha256').update(value).digest('hex')
const segment = (i:number) => String(i).padStart(8,'0') + '.json'
const prefix = 'yls-paf-sim-'
const checkpoints = (root:string) => root + '.checkpoints'
// The test controller can restore the entire journal/checkpoint pair.
// This third, append-only sequence belongs to an independent restore set.
const witnesses = (root:string) => /^yls-dr-[a-zA-Z0-9]{6}$/.test(basename(dirname(root)))
  ? join(dirname(root),'witness',basename(root)) : null
const initialDigest = (root:string) => digestOf(basename(root))
const checkpoint = (length:number, hash:string) => JSON.stringify({ length, hash })

function exclusive(path:string, data:string) {
  const fd = openSync(path,'wx',0o600)
  try {
    writeFileSync(fd,data)
    fsyncSync(fd)
  } finally {
    closeSync(fd)
  }
}

export function createPafLedger() {
  const root = mkdtempSync(join(tmpdir(),prefix))
  mkdirSync(checkpoints(root),{ mode:0o700 })
  const witness = witnesses(root)
  if (witness) {
    mkdirSync(witness,{ mode:0o700 })
    exclusive(join(witness,segment(0)),checkpoint(0,initialDigest(root)))
  }
  exclusive(join(checkpoints(root),segment(0)),checkpoint(0,initialDigest(root)))
  return root
}

function check(value:unknown):asserts value {
  if (!value) throw Error('Hold for YLS ledger review.')
}

function readFile(path:string) {
  const stat = lstatSync(path)
  check(stat.isFile() && stat.nlink === 1 && stat.size < 2048)
  return readFileSync(path,'utf8')
}

/** One scratch directory per simulation run, shared across drafts and team clients. */
export function readPafLedger(root:string, identity:readonly string[]) {
  check(root === resolve(root) && dirname(root) === resolve(tmpdir()) && /^yls-paf-sim-[a-zA-Z0-9]{6}$/.test(basename(root)))
  const witness = witnesses(root)
  check(lstatSync(root).isDirectory() && lstatSync(checkpoints(root)).isDirectory() &&
    (!witness || lstatSync(witness).isDirectory()))
  const scope = digestOf(JSON.stringify(identity))
  const names = readdirSync(root).sort()
  const billing = new BillingBook()
  const transfers = new TransferBook()
  let previous = initialDigest(root)
  let ref:string | null = null
  let revision = 0
  let denyKey:string | null = null
  let acknowledged = false

  const observed = [checkpoint(0,previous)]
  for (const [index,name] of names.entries()) {
    check(name === segment(index + 1))
    const text = readFile(join(root,name))
    const saved = receipt.parse(JSON.parse(text))
    check(saved.previous === previous)
    previous = digestOf(text)
    observed.push(checkpoint(index+1,previous))
    const e = saved.event
    if (e.type !== 'link' && e.type !== 'disconnect' && e.type !== 'ack') {
      transfers.apply(e,saved.scope,(event,key)=>billing.apply(event,key))
    } else if (saved.scope === scope) {
      if (e.type === 'link') {
        check((!ref || ref === e.ref) && e.revision >= revision)
        ref = e.ref
        revision = e.revision
      } else if (e.type === 'disconnect') {
        check(!denyKey)
        denyKey = e.key
      } else {
        check(denyKey === e.key)
        acknowledged = true
      }
    }
  }
  // A complete but older pair is internally consistent. Compare every
  // committed entry with the independent head, including the empty ledger.
  for (const folder of witness ? [checkpoints(root),witness] : [checkpoints(root)]) {
    const seals = readdirSync(folder).sort()
    check(seals.length === observed.length && seals.every((name,index)=>name===segment(index)))
    // Existing single-process runs retain the initial and head checks.
    const indexes = witness ? observed.keys() : [0,names.length]
    for (const i of indexes) check(readFile(join(folder,segment(i)))===observed[i])
  }
  billing.summary()

  // Write the independent sequence first. A crash between writes leaves
  // incompatible heads. No reader can mistake the old pair for current.
  function append(event:Entry) {
    // A reader opened before a restore must not append beyond a gap.
    // A competing writer that already won will own the next exclusive file.
    if (witness) for (const [index,seal] of observed.entries()) {
      const name = segment(index)
      check(readFile(join(checkpoints(root),name))===seal &&
        readFile(join(witness,name))===seal &&
        (index===0 || checkpoint(index,digestOf(readFile(join(root,name))))===seal))
    }
    const nextReceipt = receipt.parse({ previous, scope, event })
    const checked = nextReceipt.event
    if (checked.type !== 'link' && checked.type !== 'disconnect' && checked.type !== 'ack') {
      transfers.apply(checked,scope,(event,key)=>billing.apply(event,key))
    }
    const data = JSON.stringify(nextReceipt)
    const next = segment(names.length + 1)
    const seal = checkpoint(names.length + 1,digestOf(data))
    if (witness) exclusive(join(witness,next),seal)
    exclusive(join(checkpoints(root),next),seal)
    exclusive(join(root,next),data)
  }
  return { ref, revision, denyKey, acknowledged, billing, append,
    transfer:(id:string,binding:string)=>transfers.find(id,binding,scope) }
}
