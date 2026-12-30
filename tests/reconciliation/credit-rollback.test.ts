import { strict as assert } from 'node:assert'
import { mkdtempSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, it } from 'mocha'
import { CreditReviewRequired, creditRegister, guardPath, registerPath } from './credit-register'
import { replayForCredit, runStage } from './rollover-review'
import { newRoot, store } from './rollover-store'
import { exerciseSupplierCredit } from './supplier-credit-review'

function snapshot(dir:string) {
  return readdirSync(dir).sort().map(name=>({name,body:readFileSync(join(dir,name))}))
}

function restore(dir:string,backup:ReturnType<typeof snapshot>) {
  const offline = mkdtempSync(join(tmpdir(),'yls-rollback-offline-'))
  for (const file of readdirSync(dir)) renameSync(join(dir,file),join(offline,file))
  for (const {name,body} of backup) writeFileSync(join(dir,name),body,{flag:'wx',mode:0o600})
  assert.deepEqual(snapshot(dir),backup)
}

function prepare() {
  const root = newRoot()
  const {anchor} = runStage(root,'december')
  runStage(root,'january')
  const acceptance = registerPath(root)
  const guard = guardPath(root)
  const history = store(root).history
  const original = snapshot(root)
  const unused = snapshot(acceptance)
  const before = replayForCredit(root)
  function assertHeld() {
    const evidence = [root,acceptance,history,history+'.checkpoints']
    const saved = evidence.map(snapshot)
    for (const op of ['credit','credit-replay'] as const) {
      assert.throws(()=>exerciseSupplierCredit(root,op),error=>
        error instanceof CreditReviewRequired && error.code==='SUPPLIER_CREDIT_REVIEW_REQUIRED')
      assert.deepEqual(evidence.map(snapshot),saved)
    }
    assert.deepEqual(replayForCredit(root),before)
    assert.deepEqual(before.summary?.blocked,['T2'])
    assert.equal(before.summary?.cumulativeCents,500)
    assert.equal(before.billing?.creditCents,0)
    assert.equal(before.billing?.feeCents,0)
    assert.equal(before.billing?.settlements,0)
  }
  return {root,anchor,guard,acceptance,original,unused,assertHeld}
}

function rollback() {
  const state = prepare()
  const {root,guard,acceptance,original,unused} = state
  assert(exerciseSupplierCredit(root,'credit').recorded)
  const current = snapshot(root)
  const accepted = snapshot(acceptance)
  const posted = snapshot(guard)
  restore(root,original)
  restore(acceptance,unused)
  assert.deepEqual(snapshot(guard),posted)
  assert(!store(root).hasCredit())
  return {...state,current,accepted}
}

describe('Staff review after the credit and its acceptance both roll back',()=>{
  let env:NodeJS.ProcessEnv
  beforeEach(()=>{env=process.env;process.env={...env,NODE_ENV:'test'}})
  afterEach(()=>{process.env=env})

  it('detects an authentic older permission and persists a hold even when newer files return',()=>{
    const {root,guard,acceptance,current,accepted,assertHeld} = rollback()
    assert.deepEqual(readdirSync(guard).sort(),['intent','posted'])
    assertHeld()
    const held = snapshot(guard)
    assert.deepEqual(held.map(row=>row.name),['intent','review-required'])
    assertHeld()
    restore(acceptance,accepted)
    assertHeld()
    restore(root,current)
    assertHeld()
    assert.deepEqual(snapshot(guard),held)
  })

  it('cannot release the hold by losing the review marker, resetting a month or opening a new register',()=>{
    const {root,guard,acceptance,current,accepted,assertHeld} = rollback()
    assert.throws(()=>runStage(root,'january'),CreditReviewRequired)
    assert.throws(()=>runStage(root,'december'))
    restore(root,current)
    restore(acceptance,accepted)
    restore(guard,snapshot(guard).filter(file=>file.name!=='review-required'))
    assertHeld()
  })

  it('blocks an older replay first and prevents the ordinary posting callback from running',()=>{
    const {root,anchor,assertHeld} = rollback()
    assert.throws(()=>exerciseSupplierCredit(root,'credit-replay'),CreditReviewRequired)
    let writes = 0
    assert.throws(()=>creditRegister(root,anchor).recordOnce({},()=>{writes++}),CreditReviewRequired)
    assert.equal(writes,0)
    assertHeld()
  })

  it('requires staff review if the guard is missing, foreign, incomplete or inconsistent',()=>{
    const other = prepare()
    for (const replacement of [[],snapshot(other.guard),[{name:'unused',body:Buffer.from('changed')}],
      [{name:'pending',body:Buffer.from('interrupted')}]]) {
      const {guard,assertHeld} = rollback()
      restore(guard,replacement)
      assertHeld()
      assert.deepEqual(snapshot(guard),replacement)
    }
  })

  it('holds the restored history when an interrupted write already consumed the guard',()=>{
    const {root,anchor,acceptance,unused,assertHeld} = prepare()
    assert.throws(()=>creditRegister(root,anchor).recordOnce({},()=>{throw Error('interruption')}),/interruption/)
    restore(acceptance,unused)
    assertHeld()
  })

  it('never treats ordinary invalid input as a rollback or poisons a fresh permission',()=>{
    const {root,guard} = prepare()
    const initial = snapshot(guard)
    assert.throws(()=>exerciseSupplierCredit(root,'credit',{}))
    assert.deepEqual(snapshot(guard),initial)
    assert(exerciseSupplierCredit(root,'credit').recorded)
    assert(!exerciseSupplierCredit(root,'credit-replay').recorded)
  })
})
