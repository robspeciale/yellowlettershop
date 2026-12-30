import { strict as assert } from 'node:assert'
import { mkdtempSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, it } from 'mocha'
import { fingerprint, ReviewConflict } from '@/lib/reconciliation/journal'
import { CreditReviewRequired, guardPath, registerPath, staffPath } from './credit-register'
import { secondReviewer } from './credit-recovery'
import { read, reviewer } from './credit-resolution'
import { replayForCredit, runStage } from './rollover-review'
import { newRoot, store } from './rollover-store'
import { exerciseSupplierCredit, reviewCreditHold } from './supplier-credit-review'
import original from './credit-evidence.json'
import fresh from './credit-recheck.json'
import note from './supplier-credit.json'

function snapshot(...dirs:string[]) {
  return dirs.map(dir=>readdirSync(dir).sort().map(name=>
    [name,fingerprint(readFileSync(join(dir,name),'utf8'))]))
}

function offline(dir:string,file:string) {
  const backup = join(mkdtempSync(join(tmpdir(),'yls-review-copy-')),file)
  const path = join(dir,file)
  renameSync(path,backup)
  return ()=>renameSync(backup,path)
}

function start() {
  const root = newRoot()
  runStage(root,'december')
  runStage(root,'january')
  const acceptance = registerPath(root)
  const guard = guardPath(root)
  const staff = staffPath(root)
  const second = staff+'.second'
  const ready = readFileSync(join(acceptance,'ready'))
  const {history} = store(root)
  const {recorded,summary} = exerciseSupplierCredit(root,'credit')
  assert(recorded)
  const records = ()=>snapshot(root,history,history+'.checkpoints',acceptance)
  const before = records()
  const audit = ()=>snapshot(guard,staff,second)
  const restore = ['accepted','consumed'].map(file=>offline(acceptance,file))
  writeFileSync(join(acceptance,'ready'),ready,{flag:'wx',mode:0o600})
  assert.throws(()=>exerciseSupplierCredit(root,'credit'),CreditReviewRequired)
  offline(acceptance,'ready')
  restore.forEach(run=>run())
  const review = reviewCreditHold(root)
  function blocked() {
    for (const op of ['credit','credit-replay'] as const) {
      assert.throws(()=>exerciseSupplierCredit(root,op),CreditReviewRequired)
    }
    assert.deepEqual(records(),before)
  }
  return {root,review,staff,second,acceptance,guard,before,records,audit,blocked,summary}
}

function stopped() {
  const state = start()
  assert.equal(state.review.interrupt(),'interrupted')
  state.blocked()
  const first = read(state.staff,'issued')
  const response = state.review.recheck(fresh)
  const issue = ()=>state.review.issueAgain(secondReviewer,response)
  const confirm = (approval:unknown)=>state.review.recover(secondReviewer,response,approval)
  return {...state,first,response,issue,confirm}
}

describe('Independent recovery of an interrupted credit confirmation',()=>{
  let env:NodeJS.ProcessEnv
  beforeEach(()=>{env=process.env;process.env={...env,NODE_ENV:'test'}})
  afterEach(()=>{process.env=env})

  it('finishes only the original review and preserves both periods, acceptance, held job and customer billing',()=>{
    const {root,review,first,issue,confirm,records,before,summary,audit,blocked,staff} = stopped()
    const spent = read(staff,'spent')
    const approval = issue()
    assert.throws(()=>review.confirm(reviewer,original,first),ReviewConflict)
    assert.throws(()=>confirm(first),ReviewConflict)
    blocked()
    assert.equal(confirm(approval),'confirmed-existing')
    assert.deepEqual(read(staff,'spent'),spent)
    const final = audit()
    assert.throws(()=>confirm(approval),ReviewConflict)
    assert.throws(()=>review.confirm(reviewer,original,first),ReviewConflict)
    assert.throws(issue,ReviewConflict)
    assert.throws(review.interrupt,ReviewConflict)
    for (const op of ['credit','credit-replay'] as const) {
      assert.deepEqual(exerciseSupplierCredit(root,op),{recorded:false,summary})
      assert.throws(()=>exerciseSupplierCredit(root,op,{...note,credit:'SIM-CN-002'}))
    }
    assert.deepEqual(records(),before)
    assert.deepEqual(audit(),final)
    assert.deepEqual(summary.blocked,['T2'])
    assert.equal(summary.netStatementCents,200)
    assert.equal(summary.cumulativeCents,500)
    assert.equal(summary.uniqueReceipts,5)
    assert.equal(summary.expenseDeltaCents,0)
    assert.equal(summary.customerDeltaCents,0)
    const billing = replayForCredit(root).billing
    assert(billing && !billing.feeCents && !billing.creditCents && !billing.settlements)
  })

  it('does not infer a supervised stop from a missing confirmation or a busy reviewer',()=>{
    const {review,blocked} = start()
    const approval = review.issue(reviewer,original)
    assert.throws(()=>review.recheck(fresh),ReviewConflict)
    assert.throws(()=>review.confirm(reviewer,original,approval,()=>{
      assert.throws(()=>review.recheck(fresh),ReviewConflict)
      throw Error('unobserved exit')
    }),/unobserved exit/)
    assert.throws(()=>review.recheck(fresh),ReviewConflict)
    assert.throws(review.interrupt,ReviewConflict)
    blocked()
    const other = start()
    other.review.confirm(reviewer,original,other.review.issue(reviewer,original))
    offline(other.staff,'confirmed')
    other.blocked()
    assert.throws(()=>other.review.recheck(fresh),ReviewConflict)
  })

  it('refuses the first reviewer, fabricated identities, earlier evidence and altered or incomplete statements',()=>{
    const {review,response,issue,blocked,audit} = stopped()
    const pending = audit()
    const wrong = [reviewer,undefined,Symbol('second fictional credit reviewer'),{role:'admin'},'SIM-REVIEWER-03']
    for (const actor of wrong) assert.throws(()=>review.issueAgain(actor,response),ReviewConflict)
    for (const row of [original,{...fresh,postingCount:2},{...fresh,credit:'SIM-CN-002'},
      {...fresh,supersedes:undefined},{...fresh,revision:1},{...fresh,receipt:'SIM-004'},
      {...fresh,status:'pending'},{...fresh,cents:-200},{...fresh,customer:true}]) {
      assert.throws(()=>review.recheck(row),ReviewConflict)
    }
    assert.throws(()=>review.issueAgain(secondReviewer,{...response,checkedAt:response.checkedAt+1}),ReviewConflict)
    assert.deepEqual(audit(),pending)
    const approval = issue()
    const issued = audit()
    for (const actor of wrong) assert.throws(()=>review.recover(actor,response,approval),ReviewConflict)
    assert.throws(()=>review.recover(secondReviewer,response,{...approval,id:response.id}),ReviewConflict)
    assert.throws(issue,ReviewConflict)
    assert.deepEqual(audit(),issued)
    blocked()
  })

  it('refuses evidence and approvals from a different interruption with identical statement data',()=>{
    const a = stopped()
    const b = stopped()
    assert.throws(()=>a.review.issueAgain(secondReviewer,b.response),ReviewConflict)
    const originalApproval = a.issue()
    const other = b.issue()
    assert.throws(()=>a.confirm(other),ReviewConflict)
    assert.throws(()=>a.review.recover(secondReviewer,b.response,other),ReviewConflict)
    assert.throws(()=>b.confirm(originalApproval),ReviewConflict)
    a.blocked()
    b.blocked()
  })

  it('rejects expired evidence and decisions at the five-minute boundary',()=>{
    const {review,issue,response,confirm,blocked} = stopped()
    const now = Date.now
    try {
      Date.now = ()=>response.checkedAt+300000
      assert.throws(issue,ReviewConflict)
      Date.now = now
      const approval = issue()
      Date.now = ()=>approval.issuedAt+300000
      assert.throws(()=>confirm(approval),ReviewConflict)
      assert.throws(()=>review.issueAgain(secondReviewer,response),ReviewConflict)
    } finally {Date.now=now}
    blocked()
  })

  it('closes recovery at fifteen minutes even with a recent approval and keeps timely decisions valid',()=>{
    const {staff,review,confirm,root} = stopped()
    const {stoppedAt} = read(staff,'route') as {stoppedAt:number}
    const now = Date.now
    try {
      Date.now = ()=>stoppedAt+899998
      const response = review.recheck(fresh)
      const approval = review.issueAgain(secondReviewer,response)
      Date.now = ()=>stoppedAt+900000
      assert.throws(()=>review.recheck(fresh),ReviewConflict)
      assert.throws(()=>review.recover(secondReviewer,response,approval),ReviewConflict)
      Date.now = ()=>stoppedAt+899999
      assert.equal(review.recover(secondReviewer,response,approval),'confirmed-existing')
      Date.now = ()=>stoppedAt+1200000
      assert.equal(exerciseSupplierCredit(root,'credit').recorded,false)
      assert.throws(()=>confirm(approval),ReviewConflict)
    } finally {Date.now=now}
  })

  it('rechecks original and interrupted records before spending the second approval',()=>{
    const {staff,second,guard,acceptance,root,confirm,issue,audit,blocked} = stopped()
    const approval = issue()
    const before = audit()
    for (const [dir,name] of [[staff,'issued'],[staff,'route'],[staff,'spent'],[second,'issued'],
      [second,'key'],[guard,'intent'],[acceptance,'accepted'],[root,'january.seal'],[root,'supplier-credit.json']]) {
      const restore = offline(dir,name)
      assert.throws(()=>confirm(approval))
      restore()
      assert.deepEqual(audit(),before)
    }
    blocked()
  })

  it('cannot revive the first approval by restoring its staff directory alone',()=>{
    const {review,staff,first,blocked} = stopped()
    const restoreRoute = offline(staff,'route')
    const restoreSpend = offline(staff,'spent')
    assert.throws(()=>review.confirm(reviewer,original,first),ReviewConflict)
    assert.throws(()=>review.recheck(fresh))
    blocked()
    restoreSpend()
    restoreRoute()
    assert.throws(()=>review.confirm(reviewer,original,first),ReviewConflict)
    blocked()
  })

  it('never reuses either approval after a second interruption or loss of the recovery receipt',()=>{
    const {staff,second,guard,confirm,first,issue,review,blocked} = stopped()
    const approval = issue()
    confirm(approval)
    offline(second,'confirmed')
    renameSync(join(guard,'recovered'),join(guard,'interrupted'))
    assert.throws(()=>review.confirm(reviewer,original,first),ReviewConflict)
    assert.throws(()=>confirm(approval),ReviewConflict)
    assert.throws(issue,ReviewConflict)
    assert.throws(()=>review.recheck(fresh),ReviewConflict)
    assert(read(staff,'recovery-spent'))
    blocked()
  })

  it('holds a completed review if the original decision disappears, even after it returns',()=>{
    const {staff,issue,confirm,review,blocked} = stopped()
    const approval = issue()
    confirm(approval)
    const restore = offline(staff,'spent')
    blocked()
    restore()
    assert.throws(()=>confirm(approval),ReviewConflict)
    assert.throws(()=>review.recheck(fresh),ReviewConflict)
    blocked()
  })
})
