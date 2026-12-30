import { strict as assert } from 'node:assert'
import { mkdtempSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, it } from 'mocha'
import { fingerprint, ReviewConflict } from '@/lib/reconciliation/journal'
import { reviewer, supplierPacket } from './combined-invoice.fixture'
import { read } from './credit-resolution'
import { beforeLateCredit, snapshot } from './redstone-backup'
import { checkpointPath, lateMemo, RedstoneCreditReviewRequired, reviewAfterClose, reviewRedstoneHold, staffPath } from './redstone-credit'
import { redstoneReviewer as first } from './redstone-credit-resolution'
import { secondRedstoneReviewer as second } from './redstone-credit-recovery'

const invoice=supplierPacket().documents.find(d=>d.kind==='invoice')!
const deliver=(root:string)=>reviewAfterClose(root,reviewer,{kind:'credit',evidence:lateMemo()})
const check=(root:string)=>reviewAfterClose(root,reviewer,{kind:'read'})
const replay=(root:string)=>reviewAfterClose(root,reviewer,{kind:'invoice',evidence:invoice})

function isolate(dir:string,name:string) {
  const offline=join(mkdtempSync(join(tmpdir(),'yls-redstone-interrupted-')),name)
  const path=join(dir,name)
  renameSync(path,offline)
  return ()=>renameSync(offline,path)
}

function held() {
  const sample=beforeLateCredit()
  const {root,register}=sample
  const desk=staffPath(root)
  const other=desk+'.second'
  const guard=checkpointPath(root)
  const review=reviewRedstoneHold(root)
  const {recovery}=review
  const records=()=>[root,register].map(snapshot)
  const audit=()=>[guard,desk,other].map(dir=>snapshot(dir).map(([name,data])=>[name,fingerprint(data.toString())]))
  const posted=deliver(root)
  assert.equal(posted.action,'recorded')
  const before=records()
  const restored=sample.restoreBoth()
  assert.throws(()=>check(root),RedstoneCreditReviewRequired)
  restored()
  restored.returnEvidence()
  function blocked() {
    for (const op of [check,deliver,replay]) assert.throws(()=>op(root),RedstoneCreditReviewRequired)
    assert.deepEqual(records(),before)
  }
  return {...sample,desk,other,guard,review,recovery,records,audit,posted,before,blocked}
}

function interrupted() {
  const state=held()
  const {desk,other,guard,review,recovery}=state
  assert.equal(recovery.interrupt(),'interrupted')
  assert.deepEqual(readdirSync(desk).sort(),['hold','issued','key','spent'])
  assert.deepEqual(readdirSync(guard).sort(),['intent','interrupted'])
  const prior=read(desk,'issued') as {approval:{body:{request:string}};evidence:{id:string}}
  const stop=read(other,'stop') as {body:{stoppedAt:number}}
  const reuse=()=>review.confirm(first,prior.evidence,prior.approval)
  const fresh=recovery.evidence(second)
  const issue=()=>recovery.issue(second,fresh)
  const confirm=(approval:unknown)=>recovery.confirm(second,fresh,approval)
  return {...state,prior,reuse,fresh,issue,confirm,stoppedAt:stop.body.stoppedAt}
}

describe('Interrupted Redstone credit confirmation',function(){
  // A real local child must exit before its supervisor can authenticate the stop.
  this.timeout(90000)
  let env:NodeJS.ProcessEnv
  const clock=Date.now
  beforeEach(()=>{env=process.env;process.env={...env,NODE_ENV:'test'}})
  afterEach(()=>{process.env=env;Date.now=clock})

  it('requires a new review and keeps the original single credit and both spent decisions intact',()=>{
    const s=interrupted()
    const spent=read(s.desk,'spent')
    assert.throws(s.reuse,ReviewConflict)
    assert.equal(s.fresh.supersedes,s.prior.evidence.id)
    assert.notEqual(s.fresh.id,s.prior.evidence.id)
    assert(s.fresh.observedAt>=s.stoppedAt)
    const approval=s.issue()
    assert.notEqual(approval.body.request,s.prior.approval.body.request)
    assert.throws(()=>s.confirm(s.prior.approval),ReviewConflict)
    s.blocked()
    assert.equal(s.confirm(approval),'confirmed-existing')
    const done=s.audit()
    assert.throws(s.reuse,ReviewConflict)
    assert.throws(s.issue,ReviewConflict)
    assert.throws(()=>s.confirm(approval),ReviewConflict)
    assert.throws(s.recovery.interrupt,ReviewConflict)
    assert.deepEqual(read(s.desk,'spent'),spent)
    const {balance}=s.posted
    assert.deepEqual([balance.lateCount,balance.lateCents,balance.originalCreditCents,
      balance.costCents,balance.postageCents,balance.contributionCents],[1,608,127,50676,41082,8824])
    assert.deepEqual(balance.charges,s.original.charges)
    assert.deepEqual(balance.charges.map(c=>c.agreedCents),[12500,20000,27000])
    for (const op of [replay,deliver,deliver]) assert.deepEqual(op(s.root),{action:'replay',balance})
    assert.throws(()=>reviewAfterClose(s.root,reviewer,{kind:'credit',evidence:{...lateMemo(),id:'SIM-C19'}}),ReviewConflict)
    assert.deepEqual(s.records(),s.before)
    assert.deepEqual(s.audit(),done)
  })

  it('does not treat a pending review, unobserved failure or lost confirmation as a supervised stop',()=>{
    const {review,recovery,blocked}=held()
    const evidence=review.evidence(first)
    const approval=review.issue(first,evidence)
    const recheck=()=>recovery.evidence(second)
    assert.throws(recheck,ReviewConflict)
    assert.throws(()=>review.confirm(first,evidence,approval,()=>{
      assert.throws(recheck,ReviewConflict)
      throw Error('unobserved stop')
    }),/unobserved stop/)
    assert.throws(recheck,ReviewConflict)
    assert.throws(recovery.interrupt,ReviewConflict)
    assert.throws(()=>review.confirm(first,evidence,approval),ReviewConflict)
    blocked()
    const completed=held()
    const supplied=completed.review.evidence(first)
    completed.review.confirm(first,supplied,completed.review.issue(first,supplied))
    isolate(completed.desk,'confirmed')
    completed.blocked()
    assert.throws(()=>completed.recovery.evidence(second),ReviewConflict)
  })

  it('blocks the first reviewer and forged authority, altered evidence and a changed approval',()=>{
    const {recovery,prior,fresh,issue,confirm,blocked,audit}=interrupted()
    const invalid=[first,reviewer,null,{role:'super_admin'},'SIM-REDSTONE-REVIEWER-03',
      Symbol('second independent fictional Redstone reviewer')]
    for (const session of invalid) {
      assert.throws(()=>recovery.evidence(session),ReviewConflict)
      assert.throws(()=>recovery.issue(session,fresh),ReviewConflict)
    }
    const bad=[prior.evidence,null,{...fresh,status:'pending'},{...fresh,cents:607},{...fresh,postingCount:2},
      {...fresh,stop:'0'.repeat(64)},{...fresh,observedAt:fresh.observedAt+1},{...fresh,approved:true},
      ...Object.keys(fresh).map(k=>Object.fromEntries(Object.entries(fresh).filter(([key])=>key!==k)))]
    for (const value of bad) assert.throws(()=>recovery.issue(second,value),ReviewConflict)
    const ticket=issue()
    const saved=audit()
    for (const session of invalid) assert.throws(()=>recovery.confirm(session,fresh,ticket),ReviewConflict)
    for (const value of bad) assert.throws(()=>recovery.confirm(second,value,ticket),ReviewConflict)
    for (const changed of [null,true,prior.approval,{...ticket,seal:'0'.repeat(64)},
      {...ticket,body:{...ticket.body,request:prior.approval.body.request}}]) {
      assert.throws(()=>confirm(changed),ReviewConflict)
    }
    assert.throws(issue,ReviewConflict)
    blocked()
    assert.deepEqual(audit(),saved)
  })

  it('refuses a different interruption with identical supplier facts',()=>{
    const a=interrupted()
    const b=interrupted()
    assert.throws(()=>a.recovery.issue(second,b.fresh),ReviewConflict)
    const own=a.issue()
    const other=b.issue()
    assert.throws(()=>a.confirm(other),ReviewConflict)
    assert.throws(()=>b.recovery.confirm(second,a.fresh,own),ReviewConflict)
    a.blocked()
    b.blocked()
  })

  it('rejects evidence and approvals at five minutes and closes recovery at fifteen minutes',()=>{
    const a=interrupted()
    const b=interrupted()
    let now=a.fresh.observedAt+300000
    Date.now=()=>now
    assert.throws(a.issue,ReviewConflict)
    const replacement=a.recovery.evidence(second)
    const ticket=a.recovery.issue(second,replacement)
    now=ticket.body.issuedAt+300000
    assert.throws(()=>a.recovery.confirm(second,replacement,ticket),ReviewConflict)
    a.blocked()
    now=b.stoppedAt+899998
    const later=b.recovery.evidence(second)
    const late=b.recovery.issue(second,later)
    now=b.stoppedAt+900000
    assert.throws(()=>b.recovery.confirm(second,later,late),ReviewConflict)
    b.blocked()
  })

  it('validates a timely second decision at spend time even on a later restart',()=>{
    const s=interrupted()
    let now=s.stoppedAt+899999
    Date.now=()=>now
    const response=s.recovery.evidence(second)
    const approval=s.recovery.issue(second,response)
    assert.equal(s.recovery.confirm(second,response,approval),'confirmed-existing')
    now+=86400000
    assert.deepEqual(check(s.root).balance,s.posted.balance)
    assert.throws(()=>s.recovery.confirm(second,response,approval),ReviewConflict)
  })

  it('requires the original spend, observed stop and retained credit files before consuming a new decision',()=>{
    const s=interrupted()
    const ticket=s.issue()
    const before=s.audit()
    for (const [dir,name] of [[s.desk,'spent'],[s.desk,'issued'],[s.desk,'hold'],[s.other,'stop'],
      [s.other,'issued'],[s.guard,'intent'],[s.guard,'interrupted'],[s.root,'other.json'],
      [s.register,'accepted.json'],[s.register,'consumed']]) {
      const restore=isolate(dir,name)
      assert.throws(s.reuse,ReviewConflict)
      assert.throws(()=>s.confirm(ticket),ReviewConflict)
      restore()
      assert.deepEqual(s.audit(),before)
    }
    isolate(s.other,'stop')
    writeFileSync(join(s.other,'stop'),'{}',{flag:'wx'})
    assert.throws(()=>s.confirm(ticket),ReviewConflict)
    s.blocked()
  })

  it('does not reopen either decision after another interruption or loss of second-review files',()=>{
    const s=interrupted()
    const ticket=s.issue()
    assert.throws(()=>s.recovery.confirm(second,s.fresh,ticket,()=>{throw Error('second stop')}),/second stop/)
    const spent=read(s.desk,'recovery-spent')
    assert.throws(s.reuse,ReviewConflict)
    assert.throws(()=>s.confirm(ticket),ReviewConflict)
    isolate(s.other,'issued')
    assert.throws(s.issue,ReviewConflict)
    assert.throws(s.recovery.interrupt,ReviewConflict)
    assert.deepEqual(read(s.desk,'recovery-spent'),spent)
    s.blocked()
  })

  it('keeps the first approval spent when the first staff folder and checkpoint return to an earlier state',()=>{
    const s=interrupted()
    isolate(s.desk,'spent')
    renameSync(join(s.guard,'interrupted'),join(s.guard,'review-required'))
    assert.throws(s.reuse,ReviewConflict)
    assert.throws(s.issue,ReviewConflict)
    s.blocked()
  })

  it('holds each interrupted decision even when its spend receipt alone rolls back',()=>{
    const a=held()
    const evidence=a.review.evidence(first)
    const ticket=a.review.issue(first,evidence)
    assert.throws(()=>a.review.confirm(first,evidence,ticket,()=>{throw Error('first stop')}),/first stop/)
    isolate(a.desk,'spent')
    assert.throws(()=>a.review.confirm(first,evidence,ticket),ReviewConflict)
    a.blocked()
    const b=interrupted()
    const other=b.issue()
    assert.throws(()=>b.recovery.confirm(second,b.fresh,other,()=>{throw Error('second stop')}),/second stop/)
    isolate(b.desk,'recovery-spent')
    assert.throws(()=>b.confirm(other),ReviewConflict)
    assert.throws(b.reuse,ReviewConflict)
    b.blocked()
  })

  it('requires further review after a second rollback, even with both approvals and newer records back',()=>{
    const s=interrupted()
    const approval=s.issue()
    s.confirm(approval)
    const rolled=s.restoreBoth()
    assert.throws(()=>deliver(s.root),RedstoneCreditReviewRequired)
    rolled()
    rolled.returnEvidence()
    assert.deepEqual(readdirSync(s.guard).sort(),['intent','review-again'])
    assert.throws(s.reuse,ReviewConflict)
    assert.throws(()=>s.confirm(approval),ReviewConflict)
    s.blocked()
  })

  it('holds missing confirmation history even if the file subsequently returns',()=>{
    const s=interrupted()
    const approval=s.issue()
    s.confirm(approval)
    const restore=isolate(s.other,'confirmed')
    assert.throws(()=>check(s.root),RedstoneCreditReviewRequired)
    restore()
    assert.throws(()=>s.confirm(approval),ReviewConflict)
    s.blocked()
  })
})
