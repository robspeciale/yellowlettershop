import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import fs, { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { mock } from 'node:test'
import { afterEach, beforeEach, describe, it } from 'mocha'
import { ReviewConflict } from '@/lib/reconciliation/journal'
import { BatchReviewRequired, checkpointPath, reservationBook, retryReservation, reviewBatchHold,
  staffA, staffB } from './smart-reservation'
import { beforeBatchReservation, snapshot } from './smart-reservation-backup'
import { exerciseConfirmation } from './smart-reservation-app'
import { batchReviewer as first, secondBatchReviewer as second } from './smart-reservation-resolution'

function prepare() {
  const sample=beforeBatchReservation()
  const {root}=sample
  const original=exerciseConfirmation(root,'batch-save')
  const restored=sample.restoreBoth()
  assert.throws(()=>reservationBook(root,staffA),BatchReviewRequired)
  restored.returnCopy('app')
  restored.returnCopy('acceptance')
  const review=reviewBatchHold(root)
  const evidence=review.evidence(first)
  const approval=review.issue(first,evidence)
  const guard=checkpointPath(root)
  const desk=guard+'.staff-0001-1'
  const next=desk+'.second'
  function held() {
    assert.throws(()=>reservationBook(root,staffB),BatchReviewRequired)
    assert.throws(()=>retryReservation(root,staffA,sample.intent),BatchReviewRequired)
  }
  return {...sample,...restored,review,evidence,approval,guard,desk,next,original,held}
}

function interrupt() {
  const s=prepare()
  const pid=s.review.interrupt(first,s.evidence,s.approval)
  assert.notEqual(pid,process.pid)
  assert(existsSync(join(s.guard,'0001.review-interrupted')))
  assert(!existsSync(join(s.desk,'confirmed')))
  const used=JSON.parse(readFileSync(join(s.desk,'spent'),'utf8')).body
  assert.equal(used.pid,pid)
  assert.deepEqual(used.approval,s.approval)
  assert.deepEqual(used.evidence,s.evidence)
  s.held()
  s.unchanged()
  const recovery=reviewBatchHold(s.root).recovery
  const fresh=recovery.evidence(second)
  const replacement=recovery.issue(second,fresh)
  assert.notEqual(fresh.body.id,s.evidence.body.id)
  assert.notEqual(replacement.body.id,s.approval.body.id)
  assert.notEqual(replacement.body.reviewer,s.approval.body.reviewer)
  return {...s,recovery,fresh,replacement}
}

describe('Smart Batch Planner · interrupted staff confirmation',function(){
  this.timeout(60_000)
  const clock=Date.now
  let env:NodeJS.ProcessEnv
  beforeEach(()=>{
    env=process.env
    process.env={...env,NODE_ENV:'test'}
  })
  afterEach(()=>{ process.env=env; Date.now=clock })

  it('never promotes a pending writer, a missing reply or elapsed time to proof of exit',()=>{
    const {review,guard,desk,evidence,approval,held,unchanged}=prepare()
    assert.throws(()=>review.interrupt(second,evidence,approval),ReviewConflict)
    assert.throws(()=>review.recovery.evidence(second),ReviewConflict)
    assert.throws(()=>review.confirm(first,evidence,approval,()=>{
      assert(existsSync(join(desk,'spent')))
      assert.throws(()=>review.recovery.evidence(second),ReviewConflict)
      throw Error('unattested interruption')
    }),/unattested interruption/)
    Date.now=()=>clock()+24*60*60_000
    assert(existsSync(join(guard,'0001.review-pending')))
    assert.throws(()=>review.recovery.evidence(second),ReviewConflict)
    assert.throws(()=>review.interrupt(first,evidence,approval),ReviewConflict)
    assert.throws(()=>review.confirm(first,evidence,approval),ReviewConflict)
    held()
    unchanged()
  })

  it('requires a different reviewer, new observation and new approval for this exact interruption',()=>{
    const {review,guard,evidence,approval,held,recovery,fresh,replacement,unchanged}=interrupt()
    const before=snapshot(guard)
    for(const actor of [first,staffA,staffB,null,Symbol('second fictional reservation reviewer'),{verified:true,role:'super_admin'}]) {
      assert.throws(()=>recovery.evidence(actor),ReviewConflict)
      assert.throws(()=>recovery.issue(actor,fresh),ReviewConflict)
      assert.throws(()=>recovery.confirm(actor,fresh,replacement),ReviewConflict)
    }
    assert.throws(()=>review.evidence(first),ReviewConflict)
    assert.throws(()=>review.issue(first,evidence),ReviewConflict)
    assert.throws(()=>review.confirm(first,evidence,approval),ReviewConflict)
    assert.throws(()=>review.interrupt(first,evidence,approval),ReviewConflict)
    const other=interrupt()
    const {body}=fresh
    for(const bad of [null,evidence,other.fresh,{...fresh,body:{...body,ids:body.ids.slice(1)}},
      {...fresh,body:{...body,interruption:undefined}},{...fresh,body:{...body,owner:staffB.id}},
      {...fresh,body:{...body,operationId:randomUUID()}}]) {
      assert.throws(()=>recovery.issue(second,bad),ReviewConflict)
      assert.throws(()=>recovery.confirm(second,bad,replacement),ReviewConflict)
    }
    for(const bad of [null,approval,other.replacement,{...replacement,seal:'0'.repeat(64)},
      {...replacement,body:{...replacement.body,id:approval.body.id}}]) {
      assert.throws(()=>recovery.confirm(second,fresh,bad),ReviewConflict)
    }
    assert.throws(()=>recovery.confirm(second,recovery.evidence(second),replacement),ReviewConflict)
    assert.deepEqual(snapshot(guard),before)
    held()
    unchanged()
  })

  it('rechecks both histories and the signed stop before accepting fresh evidence',()=>{
    const {root,register,guard,desk,next,held,recovery,fresh,replacement,unchanged}=interrupt()
    const before=snapshot(guard)
    for(const file of [join(root,'reservations','0001.record'),join(register,'0001.record'),join(guard,'0001.intent'),
      join(desk,'spent'),join(next,'stop')]) {
      const bytes=readFileSync(file)
      const original=JSON.parse(file.endsWith('spent')||file.endsWith('stop')?bytes.toString():'{}')
      writeFileSync(file,JSON.stringify({...original,seal:'0'.repeat(64)}))
      assert.throws(()=>recovery.confirm(second,fresh,replacement))
      writeFileSync(file,bytes)
      renameSync(file,file+'.offline')
      assert.throws(()=>recovery.evidence(second))
      assert.throws(()=>recovery.confirm(second,fresh,replacement))
      renameSync(file+'.offline',file)
    }
    assert.deepEqual(snapshot(guard),before)
    held()
    unchanged()
  })

  it('rejects a future observation and expires evidence even when approval is newer',()=>{
    const {fresh,replacement,recovery,root,intent,original,held}=interrupt()
    const t=fresh.body.observedAt
    Date.now=()=>t-1
    assert.throws(()=>recovery.issue(second,fresh),ReviewConflict)
    assert.throws(()=>recovery.confirm(second,fresh,replacement),ReviewConflict)
    Date.now=()=>t+240_000
    const late=recovery.issue(second,fresh)
    Date.now=()=>t+300_000
    assert.throws(()=>recovery.issue(second,fresh),ReviewConflict)
    assert.throws(()=>recovery.confirm(second,fresh,late),ReviewConflict)
    held()
    const current=recovery.evidence(second)
    const approval=recovery.issue(second,current)
    Date.now=()=>t+599_999
    assert.equal(recovery.confirm(second,current,approval),'confirmed-existing')
    Date.now=()=>t+86_400_000
    assert.deepEqual(retryReservation(root,staffA,intent),original)
  })

  it('consumes one competing decision and preserves the exact assignment on restart',()=>{
    const {root,guard,review,evidence,approval,recovery,fresh,replacement,intent,selection,original,unchanged}=interrupt()
    const competing=recovery.issue(second,fresh)
    const marker=join(guard,'0001.review-interrupted')
    const read=fs.readFileSync
    let won=false
    const hook=mock.method(fs,'readFileSync',(...args:Parameters<typeof read>)=>{
      if(args[0]===marker && !won) {
        won=true
        assert.equal(reviewBatchHold(root).recovery.confirm(second,fresh,replacement),'confirmed-existing')
      }
      return read(...args)
    })
    try {
      assert.throws(()=>recovery.confirm(second,fresh,competing),ReviewConflict)
      assert(won)
    } finally { hook.mock.restore() }
    const closed=snapshot(guard)
    assert.throws(()=>review.confirm(first,evidence,approval),ReviewConflict)
    assert.throws(()=>reviewBatchHold(root).recovery.confirm(second,fresh,replacement),ReviewConflict)
    assert.deepEqual(retryReservation(root,staffA,intent),original)
    assert.deepEqual(retryReservation(root,staffB,intent),{status:'review'})
    const book=reservationBook(root,staffB)
    assert.equal(book.entries.length,1)
    assert.equal(book.entries[0].owner,staffA.id)
    assert.equal(book.reserve(selection,intent.operationId),'conflict')
    assert.equal(book.reserve(selection),'conflict')
    assert.equal(book.reserve({...selection,key:'[["SIM-1200","SIM-80"]]'}),'conflict')
    assert.deepEqual(snapshot(guard),closed)
    unchanged()
  })

  it('keeps a second interruption on hold and blocks both approvals',()=>{
    const {review,evidence,approval,guard,next,recovery,fresh,replacement,held,unchanged}=interrupt()
    assert.throws(()=>recovery.confirm(second,fresh,replacement,()=>{throw Error('second interruption')}),/second interruption/)
    assert(existsSync(join(guard,'0001.review-recovering')))
    assert(existsSync(join(next,'spent')))
    assert(!existsSync(join(next,'confirmed')))
    assert.throws(()=>review.confirm(first,evidence,approval),ReviewConflict)
    assert.throws(()=>recovery.confirm(second,fresh,replacement),ReviewConflict)
    assert.throws(()=>recovery.evidence(second),ReviewConflict)
    held()
    unchanged()
  })

  it('verifies both decisions and the interruption record on every reopen and isolates later rollbacks',()=>{
    const {root,guard,register,desk,next,review,recovery,fresh,replacement,intent,original,unchanged}=interrupt()
    assert.equal(recovery.confirm(second,fresh,replacement),'confirmed-existing')
    for(const path of [join(desk,'spent'),join(next,'stop'),join(next,'spent'),join(next,'confirmed')]) {
      const saved=readFileSync(path)
      writeFileSync(path,JSON.stringify({...JSON.parse(saved.toString()),seal:'0'.repeat(64)}))
      assert.throws(()=>retryReservation(root,staffA,intent),{code:'BATCH_RESERVATION_REVIEW_REQUIRED',reason:'confirmation'})
      writeFileSync(path,'{')
      assert.throws(()=>retryReservation(root,staffA,intent),{code:'BATCH_RESERVATION_REVIEW_REQUIRED',reason:'confirmation'})
      writeFileSync(path,saved)
      assert.deepEqual(retryReservation(root,staffA,intent),original)
    }
    const paths=[join(root,'reservations'),register]
    const files=['0001.record','0001.seal']
    for(const dir of paths) for(const name of files) renameSync(join(dir,name),dir+'-'+name)
    assert.throws(()=>reservationBook(root,staffA),BatchReviewRequired)
    for(const dir of paths) for(const name of files) renameSync(dir+'-'+name,join(dir,name))
    assert(existsSync(join(guard,'0001.2.review-required')))
    const current=review.evidence(first)
    review.interrupt(first,current,review.issue(first,current))
    assert.throws(()=>recovery.issue(second,fresh),ReviewConflict)
    assert.throws(()=>recovery.confirm(second,fresh,replacement),ReviewConflict)
    const latest=recovery.evidence(second)
    assert.equal(recovery.confirm(second,latest,recovery.issue(second,latest)),'confirmed-existing')
    assert.deepEqual(retryReservation(root,staffA,intent),original)
    unchanged()
  })
})
