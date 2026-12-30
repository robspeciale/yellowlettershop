import { strict as assert } from 'node:assert'
import { existsSync, mkdtempSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, it } from 'mocha'
import { ReviewConflict } from '@/lib/reconciliation/journal'
import { reviewer, supplierPacket } from './combined-invoice.fixture'
import { beforeLateCredit, snapshot } from './redstone-backup'
import { checkpointPath, lateMemo, reviewAfterClose, settleOriginal } from './redstone-credit'

const deliver=(root:string)=>reviewAfterClose(root,reviewer,{kind:'credit',evidence:lateMemo()})
const read=(root:string)=>reviewAfterClose(root,reviewer,{kind:'read'})
const invoice=supplierPacket().documents.find(d=>d.kind==='invoice')!
const replay=(root:string)=>reviewAfterClose(root,reviewer,{kind:'invoice',evidence:invoice})
const staffHold=(error:unknown)=>error instanceof ReviewConflict &&
  'code' in error && error.code==='REDSTONE_CREDIT_REVIEW_REQUIRED'

// Only move files created by this disposable simulation. Keep conflicting evidence offline.
function isolate(path:string) {
  renameSync(path,join(mkdtempSync(join(tmpdir(),'yls-redstone-isolated-')),'offline'))
}
function replace(dir:string,entries:ReturnType<typeof snapshot>) {
  for (const name of readdirSync(dir)) isolate(join(dir,name))
  for (const [name,bytes] of entries) writeFileSync(join(dir,name),bytes,{flag:'wx',mode:0o600})
  assert.deepEqual(snapshot(dir),entries)
}
function rollback() {
  const sample=beforeLateCredit()
  const {root,register}=sample
  const guard=checkpointPath(root)
  const before=[snapshot(root),snapshot(register)]
  const posted=deliver(root)
  assert.equal(posted.action,'recorded')
  assert.equal(posted.balance.lateCount,1)
  const current=snapshot(root)
  const accepted=snapshot(register)
  const committed=snapshot(guard)
  assert.deepEqual(committed.map(([name])=>name),['intent','posted'])
  const unchanged=sample.restoreBoth()
  assert.deepEqual([snapshot(root),snapshot(register)],before)
  assert.deepEqual(snapshot(guard),committed)
  return {...sample,guard,committed,current,accepted,unchanged}
}
function stillHeld(root:string) {
  for (const event of [read,replay,deliver,deliver]) assert.throws(()=>event(root),staffHold)
}

describe('Redstone rollback of the application and independent acceptance',()=>{
  let env:NodeJS.ProcessEnv
  beforeEach(()=>{env=process.env;process.env={...env,NODE_ENV:'test'}})
  afterEach(()=>{process.env=env})

  it('blocks the first ordinary credit delivery after restoring both pre-credit backups',()=>{
    const {root,original,restoreBoth}=beforeLateCredit()
    const posted=deliver(root)
    assert.equal(posted.action,'recorded')
    assert.equal(posted.balance.costCents,50676)
    assert.deepEqual(posted.balance.charges,original.charges)
    const unchanged=restoreBoth()
    assert.throws(()=>deliver(root),staffHold)
    unchanged()
  })

  it('detects rollback on a cold read or invoice first and preserves one hold across retries',()=>{
    for (const first of [read,replay]) {
      const {root,guard,committed,unchanged}=rollback()
      assert.throws(()=>first(root),staffHold)
      const held=snapshot(guard)
      assert.deepEqual(held,[committed[0],['review-required',committed[1][1]]])
      stillHeld(root)
      unchanged()
      assert.deepEqual(snapshot(guard),held)
    }
  })

  it('cannot clear staff review by returning current receipts, app files or losing the hold marker',()=>{
    const {root,register,guard,current,accepted}=rollback()
    assert.throws(()=>deliver(root),staffHold)
    const held=snapshot(guard)
    replace(register,accepted)
    stillHeld(root)
    replace(root,current)
    stillHeld(root)
    assert.deepEqual(snapshot(guard),held)
    isolate(join(guard,'review-required'))
    stillHeld(root)
    assert.deepEqual([snapshot(root),snapshot(register)],[current,accepted])
  })

  it('holds missing, foreign, partial and corrupted checkpoints without recreating permission',()=>{
    const other=beforeLateCredit()
    const foreign=snapshot(checkpointPath(other.root))
    deliver(other.root)
    const otherPosted=snapshot(checkpointPath(other.root))
    const invalid:ReturnType<typeof snapshot>[]=[
      [],foreign,otherPosted,[['unused',Buffer.from('')]], [otherPosted[0]],
      [['intent',Buffer.from('broken')],['posted',Buffer.from('changed')]],
    ]
    for (const bad of invalid) {
      const {root,guard,unchanged}=rollback()
      replace(guard,bad)
      stillHeld(root)
      assert.deepEqual(snapshot(guard),bad)
      unchanged()
    }
    const {root,guard,unchanged}=rollback()
    isolate(guard)
    stillHeld(root)
    assert(!existsSync(guard))
    unchanged()
  })

  it('blocks an interrupted reservation even with an apparently unused acceptance',()=>{
    const {root,register}=beforeLateCredit()
    const guard=checkpointPath(root)
    renameSync(join(guard,'unused'),join(guard,'pending'))
    const saved=[root,register,guard].map(snapshot)
    stillHeld(root)
    assert.deepEqual([root,register,guard].map(snapshot),saved)
  })

  it('requires the exact receipt committed by this checkpoint even when acceptance looks complete',()=>{
    const {root,register}=beforeLateCredit()
    deliver(root)
    const guard=checkpointPath(root)
    const before=[root,register].map(snapshot)
    const [intent,posted]=snapshot(guard)
    replace(guard,[[intent[0],Buffer.from('0'.repeat(64))],posted])
    stillHeld(root)
    assert.deepEqual(readdirSync(guard).sort(),['intent','review-required'])
    assert.deepEqual([root,register].map(snapshot),before)
  })

  it('denies unauthorized access before detection and never resets a case from a surviving checkpoint',()=>{
    const {root,register,guard,committed,unchanged}=rollback()
    for (const change of [{workspace:'SIM-FOREIGN'},{verified:false},{role:'member'}]) {
      assert.throws(()=>reviewAfterClose(root,{...reviewer,...change},{kind:'credit',evidence:lateMemo()}),
        error=>error instanceof ReviewConflict && !staffHold(error))
    }
    assert.deepEqual(snapshot(guard),committed)
    unchanged()
    stillHeld(root)
    const held=snapshot(guard)
    isolate(root)
    isolate(register)
    assert.throws(()=>settleOriginal(root,reviewer),staffHold)
    assert(!existsSync(root) && !existsSync(register))
    assert.deepEqual(snapshot(guard),held)
  })

  it('keeps a fresh case usable after rejecting a bad memo and preserves app-only recovery',()=>{
    const {root,register,restore}=beforeLateCredit()
    const guard=checkpointPath(root)
    const fresh=[root,register,guard].map(snapshot)
    assert.throws(()=>reviewAfterClose(root,reviewer,{kind:'credit',evidence:{...lateMemo(),cents:609}}),ReviewConflict)
    assert.deepEqual([root,register,guard].map(snapshot),fresh)
    const posted=deliver(root)
    const committed=snapshot(guard)
    const unchanged=restore()
    assert.deepEqual(read(root).balance,posted.balance)
    assert.equal(deliver(root).action,'replay')
    unchanged()
    assert.deepEqual(snapshot(guard),committed)
  })
})
