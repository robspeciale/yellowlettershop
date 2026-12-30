// Local rehearsal only. The guard is outside both the app and acceptance backups.
import { closeSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync,
  renameSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { randomBytes } from 'node:crypto'
import { fingerprint, ReviewConflict } from '@/lib/reconciliation/journal'
import { confirmedReview, staffDecision, staffFiles } from './credit-resolution'
import { recoveredReview, recoveryReview } from './credit-recovery'
import { store } from './rollover-store'
import type { CreditRecord } from './supplier-credit-review'

function requireState(ok:unknown):asserts ok {
  if (!ok) throw new ReviewConflict('Hold the supplier credit for review.')
}

export class CreditReviewRequired extends ReviewConflict {
  readonly code = 'SUPPLIER_CREDIT_REVIEW_REQUIRED'
  constructor() {
    super('Stop supplier credits until staff reconcile the original decision.')
  }
}

export function registerPath(root:string) {
  requireState(process.env.NODE_ENV==='test' && root===resolve(root) &&
    dirname(root)===resolve(tmpdir()) && /^yls-rollover-[a-f0-9]{24}$/.test(basename(root)))
  return join(tmpdir(),'yls-credit-'+fingerprint(root).slice(0,24))
}

export const guardPath = (root:string)=>registerPath(root)+'.guard'
export const staffPath = (root:string)=>registerPath(root)+'.staff'

function writeOnce(path:string,body:string) {
  const fd = openSync(path,'wx',0o600)
  try {
    writeFileSync(fd,body)
    fsyncSync(fd)
  } finally { closeSync(fd) }
}

function verify(path:string,expected:string) {
  const file = lstatSync(path)
  requireState(file.isFile() && file.nlink===1 && file.size===Buffer.byteLength(expected))
  requireState(readFileSync(path,'utf8')===expected)
}

function binding(root:string,anchor:string) {
  requireState(/^[0-9a-f]{64}$/.test(anchor))
  return fingerprint(JSON.stringify(['yls-credit-v1',basename(root),anchor]))
}

function files(dir:string) {
  const stat = lstatSync(dir,{throwIfNoEntry:false})
  return stat?.isDirectory() ? readdirSync(dir).sort().join('|') : null
}

function matches(path:string,expected:string) {
  const file = lstatSync(path,{throwIfNoEntry:false})
  return file?.isFile() && file.nlink===1 && file.size===Buffer.byteLength(expected) &&
    readFileSync(path,'utf8')===expected
}

// Provision exactly once when a brand-new fictional history closes December.
// Recovery never creates a replacement permission for an existing history.
export function openCreditRegister(root:string,anchor:string) {
  const dir = registerPath(root)
  const identity = binding(root,anchor)
  const guard = guardPath(root)
  mkdirSync(guard,{mode:0o700})
  mkdirSync(staffPath(root),{mode:0o700})
  writeOnce(join(staffPath(root),'key'),randomBytes(32).toString('hex'))
  const second = staffPath(root)+'.second'
  mkdirSync(second,{mode:0o700})
  writeOnce(join(second,'key'),randomBytes(32).toString('hex'))
  mkdirSync(dir,{mode:0o700})
  writeOnce(join(dir,'ready'),identity)
  writeOnce(join(guard,'unused'),identity)
}

export function creditRegister(root:string,anchor:string) {
  const dir = registerPath(root)
  const identity = binding(root,anchor)
  const ready = join(dir,'ready')
  const consumed = join(dir,'consumed')
  const accepted = join(dir,'accepted')
  const guard = guardPath(root)
  const unused = join(guard,'unused')
  const pending = join(guard,'pending')
  const intent = join(guard,'intent')
  const posted = join(guard,'posted')
  const hold = join(guard,'review-required')
  const resolved = join(guard,'resolved')
  const recovered = join(guard,'recovered')
  const interrupted = join(guard,'interrupted')
  const repeat = join(guard,'review-again')
  const staff = staffPath(root)

  function intact() {
    const proof = lstatSync(intent,{throwIfNoEntry:false})
    if (!proof?.isFile() || proof.nlink!==1 || proof.size!==64 ||
        files(dir)!=='accepted|consumed' || !matches(consumed,identity)) return false
    const note = lstatSync(accepted,{throwIfNoEntry:false})
    return note?.isFile() && note.nlink===1 && note.size<=1024 &&
      matches(intent,fingerprint(readFileSync(accepted,'utf8')))
  }

  function review(record:CreditRecord) {
    const expected = receipt(record)
    const digest = fingerprint(expected)
    function verifyHold(stopped=false) {
      const state = stopped ? 'intent|interrupted' : 'intent|review-required'
      requireState(process.env.NODE_ENV==='test' && files(guard)===state &&
        matches(stopped ? interrupted : hold,identity) && intact() &&
        matches(accepted,expected) && matches(intent,digest))
      const archive = store(root)
      requireState(archive.hasCredit() && JSON.stringify(archive.load('supplier-credit'))===JSON.stringify(record))
    }
    const decision = staffDecision(staff,identity,digest,record,verifyHold,writeOnce,()=>renameSync(hold,resolved))
    // A rollback of the first reviewer's files alone cannot reopen ordinary confirmation.
    const recovery = recoveryReview(root,staff,identity,digest,record,verifyHold,writeOnce,{
      stop:()=>renameSync(hold,interrupted),
      finish:()=>renameSync(interrupted,recovered),
    })
    return {...decision,recovery}
  }

  function matchingLocalCredit() {
    try {
      const record = store(root).load('supplier-credit')
      return !!record && typeof record==='object' && matches(accepted,receipt(record))
    } catch (error) {
      if (error instanceof SyntaxError || error instanceof ReviewConflict ||
          (error as NodeJS.ErrnoException).code==='ENOENT') return false
      throw error
    }
  }

  // Never infer a fresh permission from the absence of evidence. A concurrent
  // reader seeing a pending writer cannot release the credit or interrupt it.
  function confirmed() {
    requireState(process.env.NODE_ENV==='test')
    const state = files(guard)
    if (state==='unused' && matches(unused,identity) && staffFiles(staff)==='key') {
      if (files(dir)==='ready' && matches(ready,identity)) return false
      throw new CreditReviewRequired()
    }
    const resumed = state==='intent|recovered'
    const reviewed = state==='intent|resolved' || resumed
    const marker = resumed ? recovered : reviewed ? resolved : posted
    if ((!reviewed && state!=='intent|posted') || !matches(marker,identity)) throw new CreditReviewRequired()
    if (intact()) {
      if (!reviewed && staffFiles(staff)==='key') return true
      const verify = resumed ? recoveredReview : confirmedReview
      if (reviewed && matchingLocalCredit() && verify(staff,identity,readFileSync(intent,'utf8'))) return true
    }
    // A second incident must never reopen the original approval, even if
    // the staff receipt is also missing. This rehearsal has no reset path.
    const target = reviewed ? repeat : hold
    try { renameSync(marker,target) }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code!=='ENOENT' || !matches(target,identity)) throw error
    }
    throw new CreditReviewRequired()
  }
  function available() {
    requireState(!confirmed())
  }
  function receipt(record:object) {
    return JSON.stringify({identity,decision:fingerprint(JSON.stringify(record))})
  }
  function alreadyAccepted(record:object) {
    if (!confirmed()) return false
    verify(accepted,receipt(record))
    return true
  }
  function recordOnce(record:object,saveAndVerify:()=>void) {
    available()
    // Consume the guard first. An interrupted attempt stays blocked even if
    // the two older backups are later restored together.
    renameSync(unused,pending)
    verify(pending,identity)
    const evidence = receipt(record)
    writeOnce(intent,fingerprint(evidence))
    renameSync(ready,consumed)
    verify(consumed,identity)
    saveAndVerify()
    writeOnce(accepted,evidence)
    renameSync(pending,posted)
    requireState(alreadyAccepted(record))
  }
  return {available,alreadyAccepted,recordOnce,review}
}
