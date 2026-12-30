import { strict as assert } from 'node:assert'
import { mkdtempSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, it } from 'mocha'
import { fingerprint, ReviewConflict } from '@/lib/reconciliation/journal'
import { creditRegister, CreditReviewRequired, guardPath, registerPath, staffPath } from './credit-register'
import { reviewer } from './credit-resolution'
import { replayForCredit, runStage } from './rollover-review'
import { newRoot, store } from './rollover-store'
import { exerciseSupplierCredit, reviewCreditHold } from './supplier-credit-review'
import evidence from './credit-evidence.json'
import note from './supplier-credit.json'

function snapshot(...dirs:string[]) {
  return dirs.map(dir=>readdirSync(dir).sort().map(name=>
    [name,fingerprint(readFileSync(join(dir,name),'utf8'))]))
}

function removeFromCase(dir:string,...files:string[]) {
  const backup = mkdtempSync(join(tmpdir(),'yls-staff-rehearsal-'))
  for (const file of files) renameSync(join(dir,file),join(backup,file))
  return ()=>{for (const file of files) renameSync(join(backup,file),join(dir,file))}
}

function prepare() {
  const root = newRoot()
  const {anchor} = runStage(root,'december')
  runStage(root,'january')
  const acceptance = registerPath(root)
  const guard = guardPath(root)
  const staff = staffPath(root)
  const original = readFileSync(join(acceptance,'ready'))
  const {history} = store(root)
  const {recorded,summary} = exerciseSupplierCredit(root,'credit')
  assert(recorded)
  function rollback() {
    const restoreLocal = removeFromCase(root,'supplier-credit.json','supplier-credit.seal')
    const restoreAcceptance = removeFromCase(acceptance,'consumed','accepted')
    writeFileSync(join(acceptance,'ready'),original,{flag:'wx'})
    assert.throws(()=>exerciseSupplierCredit(root,'credit'),CreditReviewRequired)
    removeFromCase(acceptance,'ready')
    restoreAcceptance()
    restoreLocal()
    assert.throws(()=>exerciseSupplierCredit(root,'credit-replay'),CreditReviewRequired)
  }
  const review = reviewCreditHold(root)
  const records = ()=>snapshot(root,history,history+'.checkpoints',acceptance)
  const audit = ()=>snapshot(guard,staff)
  const issue = ()=>review.issue(reviewer,evidence)
  const confirm = (approval:unknown)=>review.confirm(reviewer,evidence,approval)
  return {root,anchor,guard,staff,acceptance,summary,review,rollback,issue,confirm,records,audit}
}

function held() {
  const state = prepare()
  state.rollback()
  return state
}

describe('Staff resolution of a supplier credit hold',()=>{
  let env:NodeJS.ProcessEnv
  beforeEach(()=>{env=process.env;process.env={...env,NODE_ENV:'test'}})
  afterEach(()=>{process.env=env})

  it('confirms the original credit once without releasing T2 or changing either month or customer billing',()=>{
    const {root,anchor,summary,issue,confirm,records,audit} = held()
    const before = records()
    const approval = issue()
    assert.equal(confirm(approval),'confirmed-existing')
    const closed = audit()
    assert.throws(()=>confirm(approval),ReviewConflict)
    assert.throws(issue,ReviewConflict)
    for (const op of ['credit','credit-replay'] as const) {
      assert.deepEqual(exerciseSupplierCredit(root,op),{recorded:false,summary})
      assert.throws(()=>exerciseSupplierCredit(root,op,{...note,credit:'SIM-CN-002'}))
    }
    let writes = 0
    assert.throws(()=>creditRegister(root,anchor).recordOnce({},()=>{writes++}))
    assert.equal(writes,0)
    assert.deepEqual(records(),before)
    assert.deepEqual(audit(),closed)
    assert.deepEqual(summary.blocked,['T2'])
    assert.equal(summary.netStatementCents,200)
    assert.equal(summary.uniqueReceipts,5)
    assert.equal(summary.cumulativeCents,500)
    assert.equal(summary.expenseDeltaCents,0)
    assert.equal(summary.customerDeltaCents,0)
    const billing = replayForCredit(root).billing
    assert(billing && !billing.creditCents && !billing.feeCents && !billing.settlements)
  })

  it('refuses missing, altered, extra or unposted supplier evidence even with a valid approval',()=>{
    const {root,review,issue,records,audit} = held()
    const before = records()
    const invalid = [
      ...Object.keys(evidence).map(key=>Object.fromEntries(Object.entries(evidence).filter(([name])=>name!==key))),
      ...Object.entries(evidence).map(([key,value])=>({...evidence,[key]:typeof value==='number'?value+1:'other'})),
      {...evidence,status:'pending'},{...evidence,approved:true},null,
    ]
    for (const value of invalid) assert.throws(()=>review.issue(reviewer,value),ReviewConflict)
    const approval = issue()
    const pending = audit()
    for (const value of invalid) assert.throws(()=>review.confirm(reviewer,value,approval),ReviewConflict)
    assert.throws(()=>exerciseSupplierCredit(root,'credit'),CreditReviewRequired)
    assert.deepEqual(records(),before)
    assert.deepEqual(audit(),pending)
  })

  it('blocks non-staff, the original operator, fabricated permissions and tampered approvals',()=>{
    const {review,issue,confirm,audit,root} = held()
    const invalid = [null,Symbol('independent fictional credit reviewer'),'staff-demo',{admin:true},'SIM-REVIEWER-02']
    for (const session of invalid) assert.throws(()=>review.issue(session,evidence),ReviewConflict)
    const approval = issue()
    const pending = audit()
    for (const session of invalid) assert.throws(()=>review.confirm(session,evidence,approval),ReviewConflict)
    for (const change of [null,true,{...approval,role:'admin'},{...approval,seal:'a'.repeat(64)},
      ...Object.keys(approval.body).map(key=>({...approval,body:{...approval.body,[key]:'other'}}))]) {
      assert.throws(()=>confirm(change))
    }
    assert.throws(issue,ReviewConflict)
    assert.throws(()=>exerciseSupplierCredit(root,'credit'),CreditReviewRequired)
    assert.deepEqual(audit(),pending)
  })

  it('requires the actual hold and rejects an approval from an otherwise identical case',()=>{
    const first = prepare()
    assert.throws(first.issue,ReviewConflict)
    first.rollback()
    const approval = first.issue()
    const second = held()
    const own = second.issue()
    assert.throws(()=>second.confirm(approval),ReviewConflict)
    assert.equal(second.confirm(own),'confirmed-existing')
    assert.equal(first.confirm(approval),'confirmed-existing')
  })

  it('rejects future and expired decisions, and retains a timely confirmation after expiry',()=>{
    const {issue,confirm,root} = held()
    const approval = issue()
    const now = Date.now
    try {
      for (const offset of [-1,300000]) {
        Date.now = ()=>approval.body.issuedAt+offset
        assert.throws(()=>confirm(approval),ReviewConflict)
      }
      Date.now = ()=>approval.body.issuedAt+299999
      assert.equal(confirm(approval),'confirmed-existing')
      Date.now = ()=>approval.body.issuedAt+300001
      assert.equal(exerciseSupplierCredit(root,'credit').recorded,false)
    } finally {Date.now=now}
  })

  it('rechecks the original records and independent acceptance after approval issuance',()=>{
    const {issue,confirm,root,acceptance,guard,audit} = held()
    const approval = issue()
    const pending = audit()
    for (const [dir,file] of [[root,'supplier-credit.seal'],[root,'supplier-credit.json'],
      [root,'december.json'],[root,'january.seal'],[acceptance,'accepted'],[acceptance,'consumed'],[guard,'intent']]) {
      const restore = removeFromCase(dir,file)
      assert.throws(()=>confirm(approval))
      restore()
      assert.deepEqual(audit(),pending)
    }
    const restore = removeFromCase(root,'supplier-credit.seal','supplier-credit.json')
    assert.throws(()=>confirm(approval),ReviewConflict)
    restore()
    assert.deepEqual(audit(),pending)
    assert.throws(()=>exerciseSupplierCredit(root,'credit'),CreditReviewRequired)
  })

  it('blocks an altered authority record even if the submitted copy matches it',()=>{
    const {root,issue,confirm,staff} = held()
    const approval = issue()
    approval.body.issuedAt++
    writeFileSync(join(staff,'issued'),JSON.stringify(approval))
    assert.throws(()=>confirm(approval),ReviewConflict)
    assert.throws(()=>exerciseSupplierCredit(root,'credit'),CreditReviewRequired)
  })

  it('cannot reuse a consumed decision after an interruption before the final marker',()=>{
    const {root,issue,confirm,guard,audit} = held()
    const approval = issue()
    confirm(approval)
    renameSync(join(guard,'resolved'),join(guard,'review-required'))
    const interrupted = audit()
    assert.throws(()=>confirm(approval),ReviewConflict)
    assert.throws(issue,ReviewConflict)
    assert.throws(()=>exerciseSupplierCredit(root,'credit'),CreditReviewRequired)
    assert.deepEqual(audit(),interrupted)
  })

  it('latches another rollback even if current records return and staff supply the earlier approval',()=>{
    const {rollback,issue,confirm,root,records} = held()
    const approval = issue()
    confirm(approval)
    const before = records()
    rollback()
    assert.throws(()=>confirm(approval),ReviewConflict)
    assert.throws(issue,ReviewConflict)
    assert.throws(()=>exerciseSupplierCredit(root,'credit'),CreditReviewRequired)
    assert.deepEqual(records(),before)
  })

  it('cannot reuse the approval while the staff confirmation is missing or after its return',()=>{
    const {root,issue,confirm,staff} = held()
    const approval = issue()
    confirm(approval)
    const restore = removeFromCase(staff,'confirmed')
    assert.throws(()=>exerciseSupplierCredit(root,'credit'),CreditReviewRequired)
    assert.throws(()=>confirm(approval),ReviewConflict)
    assert.throws(issue,ReviewConflict)
    restore()
    assert.throws(()=>confirm(approval),ReviewConflict)
    assert.throws(()=>exerciseSupplierCredit(root,'credit-replay'),CreditReviewRequired)
  })
})
