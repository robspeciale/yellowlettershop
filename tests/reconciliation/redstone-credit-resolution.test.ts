import { strict as assert } from 'node:assert'
import { mkdtempSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, it } from 'mocha'
import { fingerprint, ReviewConflict } from '@/lib/reconciliation/journal'
import { reviewer, supplierPacket } from './combined-invoice.fixture'
import { beforeLateCredit, snapshot } from './redstone-backup'
import { checkpointPath, lateMemo, RedstoneCreditReviewRequired, reviewAfterClose, reviewRedstoneHold, staffPath } from './redstone-credit'
import { redstoneReviewer as staff } from './redstone-credit-resolution'

const read=(root:string)=>reviewAfterClose(root,reviewer,{kind:'read'})
const deliver=(root:string)=>reviewAfterClose(root,reviewer,{kind:'credit',evidence:lateMemo()})
const invoice=supplierPacket().documents.find(d=>d.kind==='invoice')!

function isolate(dir:string,name:string) {
  const path=join(dir,name)
  const offline=join(mkdtempSync(join(tmpdir(),'yls-redstone-review-')),name)
  renameSync(path,offline)
  return ()=>renameSync(offline,path)
}

function prepare() {
  const sample=beforeLateCredit()
  const {root,register}=sample
  const guard=checkpointPath(root)
  const desk=staffPath(root)
  const review=reviewRedstoneHold(root)
  const records=()=>[root,register].map(snapshot)
  const audit=()=>[guard,desk].map(dir=>snapshot(dir).map(([name,bytes])=>[name,fingerprint(bytes.toString())]))
  const posted=deliver(root)
  assert.equal(posted.action,'recorded')
  const originalRecords=records()
  function rollback() {
    const restored=sample.restoreBoth()
    assert.throws(()=>read(root),RedstoneCreditReviewRequired)
    restored()
    return restored.returnEvidence
  }
  return {...sample,guard,desk,posted,originalRecords,records,audit,review,rollback}
}

function held() {
  const state=prepare()
  state.rollback()()
  assert.throws(()=>deliver(state.root),RedstoneCreditReviewRequired)
  const {review}=state
  const evidence=review.evidence(staff)
  const issue=()=>review.issue(staff,evidence)
  const confirm=(approval:unknown)=>review.confirm(staff,evidence,approval)
  return {...state,evidence,issue,confirm}
}

describe('Redstone staff confirmation of an existing credit after rollback',()=>{
  let env:NodeJS.ProcessEnv
  const clock=Date.now
  beforeEach(()=>{env=process.env;process.env={...env,NODE_ENV:'test'}})
  afterEach(()=>{process.env=env;Date.now=clock})

  it('requires a real hold and the original app and acceptance records before review',()=>{
    const {review,rollback,root,register,guard}=prepare()
    assert.throws(()=>review.evidence(staff),ReviewConflict)
    const returnEvidence=rollback()
    assert.throws(()=>review.evidence(staff),ReviewConflict)
    returnEvidence()
    assert.throws(()=>deliver(root),RedstoneCreditReviewRequired)
    const evidence=review.evidence(staff)
    for (const [dir,name] of [[root,'other.json'],[register,'accepted.json'],[guard,'intent']]) {
      const restore=isolate(dir,name)
      assert.throws(()=>review.issue(staff,evidence),ReviewConflict)
      restore()
    }
    assert.equal(review.issue(staff,evidence).body.action,'confirm-existing')
    assert.throws(()=>read(root),RedstoneCreditReviewRequired)
  })

  it('confirms exactly once with unchanged original allocations, customer charges and audit on replay',()=>{
    const {root,records,originalRecords,original,posted,desk,audit,issue,confirm}=held()
    const ticket=issue()
    assert.equal(confirm(ticket),'confirmed-existing')
    const closed=audit()
    assert.deepEqual(readdirSync(desk).sort(),['confirmed','hold','issued','key','spent'])
    assert.throws(()=>confirm(ticket),ReviewConflict)
    assert.throws(issue,ReviewConflict)
    const {balance}=posted
    assert.deepEqual([balance.lateCount,balance.lateCents,balance.costCents,balance.originalCreditCents,
      balance.postageCents,balance.contributionCents],[1,608,50676,127,41082,8824])
    assert.deepEqual(balance.charges,original.charges)
    assert.deepEqual(balance.charges.map(c=>c.agreedCents),[12500,20000,27000])
    for (const event of [{kind:'invoice',evidence:invoice},{kind:'credit',evidence:lateMemo()}] as const) {
      assert.deepEqual(reviewAfterClose(root,reviewer,event),{action:'replay',balance})
    }
    for (const change of [{id:'SIM-C19'},{cents:607},{segment:'SIM-P02'},{version:3}]) {
      assert.throws(()=>reviewAfterClose(root,reviewer,{kind:'credit',evidence:{...lateMemo(),...change}}),ReviewConflict)
    }
    assert.deepEqual(read(root).balance,balance)
    assert.deepEqual(records(),originalRecords)
    assert.deepEqual(audit(),closed)
  })

  it('rejects omissions, alterations, duplicate postings and unverified evidence at both steps',()=>{
    const {evidence,review,issue,confirm,root,audit,records,originalRecords}=held()
    const invalid=[
      null,lateMemo(),{...evidence,status:'pending'},{...evidence,postingCount:2},{...evidence,approved:true},
      ...Object.keys(evidence).map(key=>Object.fromEntries(Object.entries(evidence).filter(([k])=>k!==key))),
      ...Object.entries(evidence).map(([key,val])=>({...evidence,[key]:typeof val==='number'?val+1:val+'-changed'})),
    ]
    for (const value of invalid) {
      assert.notDeepEqual(value,evidence)
      assert.throws(()=>review.issue(staff,value),ReviewConflict)
    }
    const second=review.evidence(staff)
    const ticket=issue()
    const pending=audit()
    for (const value of [...invalid,second]) assert.throws(()=>review.confirm(staff,value,ticket),ReviewConflict)
    assert.deepEqual(audit(),pending)
    assert.deepEqual(records(),originalRecords)
    assert.throws(()=>read(root),RedstoneCreditReviewRequired)
    assert.equal(confirm(ticket),'confirmed-existing')
  })

  it('blocks the original operator, untrusted roles, another case and altered or reused approvals',()=>{
    const first=held()
    const {issue,confirm,audit,evidence,review,root}=first
    const second=held()
    const invalid=[null,reviewer,true,{...reviewer,role:'super_admin'},'SIM-REDSTONE-REVIEWER-02',
      Symbol('independent fictional Redstone reviewer')]
    for (const session of invalid) {
      assert.throws(()=>review.evidence(session),ReviewConflict)
      assert.throws(()=>review.issue(session,evidence),ReviewConflict)
    }
    assert.throws(()=>review.issue(staff,second.evidence),ReviewConflict)
    const ticket=issue()
    const foreign=second.issue()
    const before=audit()
    assert.throws(issue,ReviewConflict)
    for (const session of invalid) assert.throws(()=>review.confirm(session,evidence,ticket),ReviewConflict)
    for (const change of [foreign,true,null,{...ticket,role:'admin'},{...ticket,seal:'0'.repeat(64)},
      ...Object.keys(ticket.body).map(k=>({...ticket,body:{...ticket.body,[k]:'changed'}}))]) {
      assert.throws(()=>confirm(change),ReviewConflict)
    }
    assert.deepEqual(audit(),before)
    assert.throws(()=>deliver(root),RedstoneCreditReviewRequired)
    assert.equal(confirm(ticket),'confirmed-existing')
    assert.throws(()=>second.confirm(ticket),ReviewConflict)
    assert.equal(second.confirm(foreign),'confirmed-existing')
  })

  it('requires fresh evidence and a current decision at confirmation while preserving a completed review',()=>{
    const start=Date.parse('2027-03-04T15:00:00Z')
    let now=start
    Date.now=()=>now
    const {issue,review,root}=held()
    now=start-1
    assert.throws(()=>review.evidence(staff),ReviewConflict)
    assert.throws(issue,ReviewConflict)
    now=start+300000
    assert.throws(issue,ReviewConflict)
    const fresh=review.evidence(staff)
    now+=1
    const ticket=review.issue(staff,fresh)
    const use=()=>review.confirm(staff,fresh,ticket)
    now=ticket.body.issuedAt-1
    assert.throws(use,ReviewConflict)
    now=fresh.observedAt+300000
    assert.throws(use,ReviewConflict)
    now=ticket.body.issuedAt+300000
    assert.throws(use,ReviewConflict)
    assert.throws(()=>deliver(root),RedstoneCreditReviewRequired)
    const current=held()
    const valid=current.issue()
    now=current.evidence.observedAt+299999
    assert.equal(current.confirm(valid),'confirmed-existing')
    now+=86400000
    assert.throws(use,ReviewConflict)
    assert.throws(()=>read(root),RedstoneCreditReviewRequired)
    assert.deepEqual(read(current.root).balance,current.posted.balance)
  })

  it('rechecks the exact invoice, credit, independent receipt and hold after approval',()=>{
    const {issue,confirm,audit,records,originalRecords,root,register,guard}=held()
    const ticket=issue()
    const before=audit()
    for (const [dir,name] of [[root,'original.claim'],[root,'original.json'],[root,'other.json'],
      [root,'other.claim'],[register,'consumed'],[register,'accepted.json'],[register,'accepted.claim'],
      [guard,'review-required'],[guard,'intent']]) {
      const restore=isolate(dir,name)
      assert.throws(()=>confirm(ticket),ReviewConflict)
      restore()
      assert.deepEqual(audit(),before)
      assert.deepEqual(records(),originalRecords)
    }
    assert.throws(()=>read(root),RedstoneCreditReviewRequired)
    assert.equal(confirm(ticket),'confirmed-existing')
  })

  it('rejects a changed authority record even when the submitted approval matches the replacement',()=>{
    const {issue,confirm,evidence,desk,root}=held()
    const approval=issue()
    approval.body.request='00000000-0000-4000-8000-000000000001'
    isolate(desk,'issued')
    writeFileSync(join(desk,'issued'),JSON.stringify({approval,evidence}),{flag:'wx'})
    assert.throws(()=>confirm(approval),ReviewConflict)
    assert.throws(()=>deliver(root),RedstoneCreditReviewRequired)
    assert(!readdirSync(desk).includes('spent'))
  })

  it('never reopens a spent decision when the final status rolls back',()=>{
    const {issue,confirm,root,guard,audit,records,originalRecords}=held()
    const ticket=issue()
    assert.equal(confirm(ticket),'confirmed-existing')
    renameSync(join(guard,'resolved'),join(guard,'review-required'))
    const before=audit()
    assert.throws(()=>confirm(ticket),ReviewConflict)
    assert.throws(issue,ReviewConflict)
    assert.throws(()=>deliver(root),RedstoneCreditReviewRequired)
    assert.deepEqual(records(),originalRecords)
    assert.deepEqual(audit(),before)
  })

  it('holds a second rollback even after newer files return and blocks the original decision',()=>{
    const {issue,confirm,root,guard,rollback,records,originalRecords}=held()
    const ticket=issue()
    confirm(ticket)
    const returnEvidence=rollback()
    assert.deepEqual(readdirSync(guard).sort(),['intent','review-again'])
    returnEvidence()
    assert.throws(()=>confirm(ticket),ReviewConflict)
    assert.throws(issue,ReviewConflict)
    assert.throws(()=>deliver(root),RedstoneCreditReviewRequired)
    assert.deepEqual(records(),originalRecords)
  })

  it('persists a new hold for missing staff history even after the missing file returns',()=>{
    for (const name of ['hold','issued','spent','confirmed','key']) {
      const {issue,confirm,root,desk,guard,records,originalRecords}=held()
      const ticket=issue()
      confirm(ticket)
      const restore=isolate(desk,name)
      assert.throws(()=>read(root),RedstoneCreditReviewRequired)
      restore()
      assert.deepEqual(readdirSync(guard).sort(),['intent','review-again'])
      assert.throws(()=>confirm(ticket),ReviewConflict)
      assert.throws(()=>deliver(root),RedstoneCreditReviewRequired)
      assert.deepEqual(records(),originalRecords)
    }
  })

  it('keeps a damaged posting checkpoint on hold without issuing an approvable incident',()=>{
    for (const value of ['','malformed','0'.repeat(64)]) {
      const {guard,root,desk,review}=prepare()
      isolate(guard,'intent')
      writeFileSync(join(guard,'intent'),value,{flag:'wx'})
      assert.throws(()=>read(root),RedstoneCreditReviewRequired)
      assert.deepEqual(readdirSync(guard).sort(),['intent','review-required'])
      assert.deepEqual(readdirSync(desk),['key'])
      assert.throws(()=>review.evidence(staff),ReviewConflict)
      assert.throws(()=>deliver(root),RedstoneCreditReviewRequired)
    }
  })

  it('holds partial app recovery after confirmation even if the missing posting returns',()=>{
    const {issue,confirm,root,guard}=held()
    const ticket=issue()
    confirm(ticket)
    const restore=isolate(root,'other.json')
    assert.throws(()=>reviewAfterClose(root,{...reviewer,verified:false},{kind:'read'}),ReviewConflict)
    assert.deepEqual(readdirSync(guard).sort(),['intent','resolved'])
    assert.throws(()=>read(root),RedstoneCreditReviewRequired)
    restore()
    assert.throws(()=>confirm(ticket),ReviewConflict)
    assert.throws(()=>deliver(root),RedstoneCreditReviewRequired)
  })
})
