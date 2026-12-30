import { strict as assert } from 'node:assert'
import { readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, it } from 'mocha'
import { ReviewConflict } from '@/lib/reconciliation/journal'
import { approvedRun, reviewer, supplierPacket } from './combined-invoice.fixture'
import { customerView } from './combined-invoice'
import { lateMemo, redstoneRoot, reviewAfterClose, settleOriginal } from './redstone-credit'

const invoice=supplierPacket().documents.find(d=>d.kind==='invoice')!
const deliver=(root:string,evidence:unknown=lateMemo())=>reviewAfterClose(root,reviewer,{kind:'credit',evidence})
const replay=(root:string,evidence:unknown=invoice)=>reviewAfterClose(root,reviewer,{kind:'invoice',evidence})
const read=(root:string)=>reviewAfterClose(root,reviewer,{kind:'read'})
const snapshot=(root:string)=>readdirSync(root).sort().map(name=>[name,readFileSync(join(root,name))])

describe('Late Redstone supplier credit for one fictional combined invoice',()=>{
  let env:NodeJS.ProcessEnv
  let root:string
  beforeEach(()=>{
    env=process.env
    process.env={...env,NODE_ENV:'test'}
    root=redstoneRoot()
  })
  afterEach(()=>{process.env=env})

  it('keeps both credits separate and changes only the supplier cost and contribution of C',()=>{
    const before=settleOriginal(root,reviewer).balance
    const original=snapshot(root)
    assert.deepEqual([before.costCents,before.contributionCents,before.lateCents,before.lateCount],[51284,8216,0,0])
    assert.deepEqual(replay(root).balance,before)
    assert.deepEqual(snapshot(root),original)
    const result=deliver(root)
    assert.equal(result.action,'recorded')
    const after=result.balance
    assert.deepEqual(snapshot(root).slice(0,2),original)
    assert.deepEqual([after.originalCents,after.originalCreditCents,after.lateCents,after.lateCount,
      after.costCents,after.revenueCents,after.contributionCents,after.postageCents],[51284,127,608,1,50676,59500,8824,41082])
    assert.deepEqual(after.charges,before.charges)
    assert.deepEqual(after.charges.map(c=>c.agreedCents),[12500,20000,27000])
    assert.deepEqual(after.rows.slice(0,2),before.rows.slice(0,2))
    assert.deepEqual(after.rows[2],{...before.rows[2],costCents:27816,contributionCents:-816,lateCreditCents:608})
    assert.equal(51411-after.originalCreditCents-after.lateCents,after.costCents)
    for (const {order} of approvedRun().bookings) {
      const scope={verified:true,customer:order.customer,tenant:order.tenant}
      assert.deepEqual(customerView(scope,order.id),after.charges.find(c=>c.id===order.id))
      assert.equal(customerView({...scope,tenant:'SIM-FOREIGN'},order.id),null)
    }
  })

  it('replays the original invoice and memo in either order without changing a single saved byte',()=>{
    settleOriginal(root,reviewer)
    const correct=deliver(root).balance
    const accepted=snapshot(root)
    const clone=(value:unknown)=>JSON.parse(JSON.stringify(value))
    for (const action of [()=>replay(root,clone(invoice)),()=>deliver(root,clone(lateMemo())),
      ()=>deliver(root),()=>replay(root)]) {
      assert.deepEqual(action(),{action:'replay',balance:correct})
      assert.deepEqual(snapshot(root),accepted)
    }
    assert.throws(()=>settleOriginal(root,reviewer),{code:'EEXIST'})
    assert.deepEqual(read(root).balance,correct)
    assert.deepEqual(snapshot(root),accepted)
  })

  it('holds incorrect or renamed credits before and after posting even when totals would still balance',()=>{
    assert.throws(()=>deliver(root),ReviewConflict)
    assert.throws(()=>replay(root),ReviewConflict)
    settleOriginal(root,reviewer)
    for (const credited of [false,true]) {
      if (credited) deliver(root)
      const previous=snapshot(root)
      for (const update of [
        {id:'SIM-C17'},{id:'SIM-C19'},{workspace:'SIM-OTHER'},{supplier:'SIM-OTHER'},
        {job:'SIM-J702'},{revision:1},{invoice:'SIM-I702'},{version:1},{segment:'SIM-P02'},
        {line:'postage'},{issued:'2027-02-08'},{issued:'2027-02-30'},{currency:'CAD'},
        {cents:0},{cents:607},{cents:609},{cents:-608},{cents:608.01},{cents:'608'},{customer:'SIM-A'},
      ]) assert.throws(()=>deliver(root,{...lateMemo(),...update}),ReviewConflict)
      assert.throws(()=>deliver(root,{}),ReviewConflict)
      assert.deepEqual(snapshot(root),previous)
      assert.equal(read(root).balance.lateCount,credited?1:0)
    }
  })

  it('rejects an altered, older, foreign or superseding invoice without undoing a later credit',()=>{
    settleOriginal(root,reviewer)
    const accepted=deliver(root)
    const saved=snapshot(root)
    for (const change of [{version:1},{version:3},{otherCents:0},{postageCreditCents:735},
      {postageCreditCents:0},{tenant:'SIM-OTHER'},{job:'SIM-J999'},{revision:1},{quantity:500},
      {final:false},{id:'SIM-I702'},{extra:'unverified'}]) {
      assert.throws(()=>replay(root,{...invoice,...change}),ReviewConflict)
    }
    assert.deepEqual(snapshot(root),saved)
    assert.deepEqual(replay(root).balance,accepted.balance)
  })

  it('requires verified local staff scope for every action, including a duplicate',()=>{
    const invalid=[{role:'member'},{role:'owner'},{verified:false},{workspace:'SIM-OTHER'}]
    for (const change of invalid) assert.throws(()=>settleOriginal(root,{...reviewer,...change}),ReviewConflict)
    settleOriginal(root,reviewer)
    for (const credited of [false,true]) {
      if (credited) deliver(root)
      const saved=snapshot(root)
      for (const change of invalid) {
        for (const event of [{kind:'read'},{kind:'credit',evidence:lateMemo()},{kind:'invoice',evidence:invoice}] as const) {
          assert.throws(()=>reviewAfterClose(root,{...reviewer,...change},event),ReviewConflict)
        }
      }
      assert.deepEqual(reviewAfterClose(root,{...reviewer,role:'super_admin'},{kind:'read'}),read(root))
      assert.deepEqual(snapshot(root),saved)
    }
    process.env={...process.env,NODE_ENV:'production'}
    assert.throws(()=>read(root),ReviewConflict)
    assert.throws(()=>deliver(root),ReviewConflict)
    assert.throws(()=>replay(root),ReviewConflict)
  })

  it('does not restore the old amount or replace partial evidence after interruption or damage',()=>{
    for (const name of ['other.claim','other.json','original.json','original.claim']) {
      const testRoot=redstoneRoot()
      settleOriginal(testRoot,reviewer)
      deliver(testRoot)
      const file=join(testRoot,name)
      // Move only this disposable test's own file outside its case to model a lost write.
      renameSync(file,testRoot+'-'+name+'.offline')
      const partial=snapshot(testRoot)
      for (const action of [replay,deliver,read]) assert.throws(()=>action(testRoot),ReviewConflict)
      assert.deepEqual(snapshot(testRoot),partial)
      writeFileSync(file,'{}',{flag:'wx'})
      for (const action of [replay,deliver,read]) assert.throws(()=>action(testRoot),ReviewConflict)
    }
  })
})
