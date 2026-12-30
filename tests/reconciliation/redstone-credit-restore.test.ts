import { strict as assert } from 'node:assert'
import { existsSync, mkdtempSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, it } from 'mocha'
import { ReviewConflict } from '@/lib/reconciliation/journal'
import { reviewer, supplierPacket } from './combined-invoice.fixture'
import { beforeLateCredit, snapshot } from './redstone-backup'
import { lateMemo, reviewAfterClose, settleOriginal } from './redstone-credit'

const invoice=supplierPacket().documents.find(d=>d.kind==='invoice')!
const read=(root:string)=>reviewAfterClose(root,reviewer,{kind:'read'})
const deliver=(root:string,evidence:unknown=lateMemo())=>reviewAfterClose(root,reviewer,{kind:'credit',evidence})
const replay=(root:string,evidence:unknown=invoice)=>reviewAfterClose(root,reviewer,{kind:'invoice',evidence})

function restored() {
  const sample=beforeLateCredit()
  const accepted=deliver(sample.root)
  assert.equal(accepted.action,'recorded')
  const unchanged=sample.restore()
  return {...sample,unchanged,balance:accepted.balance}
}

// Only move this exercise's generated files. Never repair or discard suspect records.
function isolate(path:string) {
  const spare=mkdtempSync(join(tmpdir(),'yls-redstone-missing-'))
  renameSync(path,join(spare,'offline'))
}

function blocked(root:string,register:string) {
  const before=snapshot(root)
  const receipt=existsSync(register)?snapshot(register):null
  for (const attempt of [read,deliver,replay]) {
    assert.throws(()=>attempt(root),ReviewConflict)
    assert.deepEqual(snapshot(root),before)
    assert.deepEqual(existsSync(register)?snapshot(register):null,receipt)
  }
}

describe('Redstone credit after a local pre-credit backup restore',()=>{
  let env:NodeJS.ProcessEnv
  beforeEach(()=>{env=process.env;process.env={...env,NODE_ENV:'test'}})
  afterEach(()=>{process.env=env})

  it('recovers from independent evidence before any delivery, without recreating the local posting',()=>{
    const {root,original,unchanged,balance}=restored()
    assert.deepEqual(readdirSync(root).sort(),['original.claim','original.json'])
    assert.equal(original.lateCount,0)
    assert.deepEqual([balance.originalCents,balance.originalCreditCents,balance.lateCents,balance.lateCount,
      balance.costCents,balance.postageCents,balance.revenueCents,balance.contributionCents],
      [51284,127,608,1,50676,41082,59500,8824])
    assert.deepEqual(balance.charges,original.charges)
    assert.deepEqual(balance.charges.map(c=>c.agreedCents),[12500,20000,27000])
    assert.deepEqual(balance.rows.slice(0,2),original.rows.slice(0,2))
    assert.deepEqual(balance.rows[2],{...original.rows[2],lateCreditCents:608,costCents:27816,contributionCents:-816})
    assert.deepEqual(read(root),{action:'read',balance})
    unchanged()
  })

  it('recognizes either the credit or the invoice as the first event after restore and never posts again',()=>{
    for (const first of [deliver,replay]) {
      const {root,unchanged,balance}=restored()
      for (const event of [first,replay,deliver,deliver,replay]) {
        assert.deepEqual(event(root),{action:'replay',balance})
        unchanged()
      }
    }
  })

  it('holds missing, partial, empty or changed independent evidence instead of initializing a fresh slot',()=>{
    for (const name of ['accepted.claim','accepted.json','consumed']) {
      const {root,register}=restored()
      const file=join(register,name)
      isolate(file)
      blocked(root,register)
      writeFileSync(file,'{}',{flag:'wx'})
      blocked(root,register)
    }
    const all=restored()
    for (const name of readdirSync(all.register)) isolate(join(all.register,name))
    blocked(all.root,all.register)
    isolate(all.register)
    blocked(all.root,all.register)
    assert.throws(()=>settleOriginal(all.root,reviewer),{code:'EEXIST'})
    assert(!existsSync(all.register))
  })

  it('holds a consumed permission without a completed receipt and a local credit without acceptance',()=>{
    const pending=beforeLateCredit()
    renameSync(join(pending.register,'ready'),join(pending.register,'consumed'))
    blocked(pending.root,pending.register)
    const sample=beforeLateCredit()
    deliver(sample.root)
    isolate(sample.register)
    blocked(sample.root,sample.register)
  })

  it('rejects a different exercise’s valid acceptance and a restored ready slot beside a local posting',()=>{
    const a=restored()
    const b=restored()
    isolate(a.register)
    renameSync(b.register,a.register)
    blocked(a.root,a.register)
    const {root,register}=beforeLateCredit()
    const [[,permission]]=snapshot(register)
    deliver(root)
    for (const name of readdirSync(register)) isolate(join(register,name))
    writeFileSync(join(register,'ready'),permission,{flag:'wx'})
    blocked(root,register)
  })

  it('holds altered supplier evidence after restore, including a renamed memo on the same charge',()=>{
    const {root,unchanged,balance}=restored()
    for (const change of [{id:'SIM-C19'},{issued:'2027-03-04'},{segment:'SIM-P02'},{workspace:'SIM-OTHER'},
      {line:'postage'},{invoice:'SIM-I702'},{cents:609},{revision:1},{version:1}]) {
      assert.throws(()=>deliver(root,{...lateMemo(),...change}),ReviewConflict)
    }
    assert.throws(()=>replay(root,{...invoice,otherCents:0}),ReviewConflict)
    assert.throws(()=>replay(root,{...invoice,tenant:'SIM-FOREIGN'}),ReviewConflict)
    assert.deepEqual(read(root).balance,balance)
    unchanged()
  })

  it('requires the original settlement and authorized staff even if acceptance survives',()=>{
    const {root,register,unchanged}=restored()
    for (const mismatch of [{verified:false},{role:'owner'},{workspace:'SIM-OTHER'}]) {
      for (const event of [{kind:'read'},{kind:'credit',evidence:lateMemo()},{kind:'invoice',evidence:invoice}] as const) {
        assert.throws(()=>reviewAfterClose(root,{...reviewer,...mismatch},event),ReviewConflict)
      }
    }
    unchanged()
    isolate(join(root,'original.claim'))
    blocked(root,register)
    isolate(root)
    assert.throws(()=>settleOriginal(root,reviewer),ReviewConflict)
    assert(!existsSync(root))
  })
})
