import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import fs, { cpSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mock } from 'node:test'
import { afterEach, beforeEach, describe, it } from 'mocha'
import { fingerprint, ReviewConflict } from '@/lib/reconciliation/journal'
import { BatchReviewRequired, checkpointPath, reservationBook, retryReservation, reviewBatchHold,
  staffA, staffB } from './smart-reservation'
import { beforeBatchReservation, snapshot } from './smart-reservation-backup'
import { exerciseConfirmation } from './smart-reservation-app'
import { batchReviewer as reviewer } from './smart-reservation-resolution'

const minute=60_000
const start=Date.parse('2027-01-22T15:05:00Z')
function prepare() {
  const sample=beforeBatchReservation()
  const {root}=sample
  const review=reviewBatchHold(root)
  assert.throws(()=>review.evidence(reviewer),ReviewConflict)
  const original=exerciseConfirmation(root,'batch-save')
  const restored=sample.restoreBoth()
  assert.throws(()=>reservationBook(root,staffA),BatchReviewRequired)
  const guard=checkpointPath(root)
  const desk=guard+'.staff-0001-1'
  return {...sample,...restored,original,review,guard,desk}
}

function ready() {
  const sample=prepare()
  sample.returnCopy('app')
  sample.returnCopy('acceptance')
  const evidence=sample.review.evidence(reviewer)
  const approval=sample.review.issue(reviewer,evidence)
  return {...sample,evidence,approval}
}

describe('Smart Batch Planner · confirm the original held reservation',()=>{
  const clock=Date.now
  let env:NodeJS.ProcessEnv
  beforeEach(()=>{
    env=process.env
    process.env={...env,NODE_ENV:'test'}
    Date.now=()=>start
  })
  afterEach(()=>{ process.env=env; Date.now=clock })

  it('needs both original histories and a separate decision before releasing the review hold',()=>{
    const {root,review,returnCopy,unchanged}=prepare()
    assert.throws(()=>review.evidence(reviewer),ReviewConflict)
    returnCopy('acceptance')
    assert.throws(()=>review.evidence(reviewer),ReviewConflict)
    returnCopy('app')
    const e=review.evidence(reviewer)
    review.issue(reviewer,e)
    assert.throws(()=>reservationBook(root,staffA),BatchReviewRequired)
    unchanged()
  })

  it('rejects self-declared permissions, other staff and unrelated reviewer credentials at each step',()=>{
    const {root,review,evidence,approval,guard,unchanged}=ready()
    const prior=snapshot(guard)
    for(const actor of [null,staffA,staffB,{...staffB,approved:true},Symbol('independent fictional reservation reviewer')]) {
      assert.throws(()=>review.evidence(actor),ReviewConflict)
      assert.throws(()=>review.issue(actor,evidence),ReviewConflict)
      assert.throws(()=>review.confirm(actor,evidence,approval),ReviewConflict)
    }
    assert.deepEqual(snapshot(guard),prior)
    assert.throws(()=>reservationBook(root,staffB),BatchReviewRequired)
    unchanged()
  })

  it('refuses incomplete, edited, substituted or cross-case evidence and forged decisions without consuming the hold',()=>{
    const {review,evidence,approval,guard,unchanged}=ready()
    const other=ready()
    const prior=snapshot(guard)
    const {body}=evidence
    assert.equal(body.ids.length,3)
    const edits=[{owner:staffB.id},{ids:body.ids.slice(1)},{ids:[...body.ids,body.ids[0]]},
      {operationId:randomUUID()},{reservationId:randomUUID()},{status:'cancelled'},{key:'[]'},
      {snapshot:'0'.repeat(64)},{workspace:'SIM-OTHER'},{acceptance:undefined},{observedAt:start+1}]
    for(const item of [null,{},body,other.evidence,...edits.map(edit=>({...evidence,body:{...body,...edit}}))]) {
      assert.throws(()=>review.issue(reviewer,item),ReviewConflict)
      assert.throws(()=>review.confirm(reviewer,item,approval),ReviewConflict)
    }
    assert.throws(()=>review.confirm(reviewer,review.evidence(reviewer),approval),ReviewConflict)
    for(const token of [null,{},approval.body,other.approval,{...approval,seal:'0'.repeat(64)},
      {...approval,body:{...approval.body,action:'reserve'}},{...approval,body:{...approval.body,id:randomUUID()}}]) {
      assert.throws(()=>review.confirm(reviewer,evidence,token),ReviewConflict)
    }
    assert.deepEqual(snapshot(guard),prior)
    unchanged()
    assert.equal(review.confirm(reviewer,evidence,approval),'confirmed-existing')
    unchanged()
  })

  it('requires fresh evidence at issue and consumption without expiring a completed decision',()=>{
    const {root,intent,review,evidence,approval,original}=ready()
    Date.now=()=>start-1
    assert.throws(()=>review.issue(reviewer,evidence),ReviewConflict)
    assert.throws(()=>review.confirm(reviewer,evidence,approval),ReviewConflict)
    Date.now=()=>start+4*minute
    const recent=review.issue(reviewer,evidence)
    Date.now=()=>start+5*minute
    assert.throws(()=>review.issue(reviewer,evidence),ReviewConflict)
    assert.throws(()=>review.confirm(reviewer,evidence,recent),ReviewConflict)
    assert.throws(()=>review.confirm(reviewer,evidence,approval),ReviewConflict)
    const fresh=review.evidence(reviewer)
    const replacement=review.issue(reviewer,fresh)
    Date.now=()=>start+10*minute-1
    assert.equal(review.confirm(reviewer,fresh,replacement),'confirmed-existing')
    Date.now=()=>start+60*minute
    assert.deepEqual(retryReservation(root,staffA,intent),original)
  })

  it('keeps the verified evidence intact when object properties arrive in a different order',()=>{
    const {review,approval,evidence,root,intent,original,unchanged}=ready()
    const body=Object.fromEntries(Object.entries(evidence.body).reverse())
    const reordered={seal:evidence.seal,body}
    assert.equal(review.confirm(reviewer,reordered,approval),'confirmed-existing')
    assert.deepEqual(retryReservation(root,staffA,intent),original)
    assert.throws(()=>review.confirm(reviewer,evidence,approval),ReviewConflict)
    unchanged()
  })

  it('returns a conflict when a competing confirmation wins during the final marker read',()=>{
    const {review,approval,evidence,root,guard,intent,original,unchanged}=ready()
    const marker=join(guard,'0001.review-required')
    const read=fs.readFileSync
    let won=false
    const hook=mock.method(fs,'readFileSync',(...args:Parameters<typeof read>)=>{
      if(args[0]===marker && !won) {
        won=true
        assert.equal(reviewBatchHold(root).confirm(reviewer,evidence,approval),'confirmed-existing')
      }
      return read(...args)
    })
    try {
      assert.throws(()=>review.confirm(reviewer,evidence,approval),ReviewConflict)
      assert(won)
    } finally { hook.mock.restore() }
    assert.deepEqual(retryReservation(root,staffA,intent),original)
    unchanged()
  })

  it('rechecks recovered evidence after approval and refuses conflicting or missing receipts',()=>{
    const {root,register,review,evidence,approval,guard,unchanged}=ready()
    const prior=snapshot(guard)
    for(const [dir,name] of [[join(root,'reservations'),'0001.record'],[register,'0001.record'],[guard,'0001.intent']]) {
      const path=join(dir,name)
      const bytes=readFileSync(path)
      writeFileSync(path,'altered')
      assert.throws(()=>review.confirm(reviewer,evidence,approval),/staff review/)
      writeFileSync(path,bytes)
      const offline=join(mkdtempSync(join(tmpdir(),'yls-batch-offline-')),name)
      renameSync(path,offline)
      assert.throws(()=>review.confirm(reviewer,evidence,approval),/staff review/)
      renameSync(offline,path)
    }
    unchanged()
    assert.deepEqual(snapshot(guard),prior)
    assert.throws(()=>reservationBook(root,staffA),BatchReviewRequired)
  })

  it('confirms only once, preserves original records and blocks overlapping, stale and repeated reservations',()=>{
    const {root,review,selection,intent,evidence,approval,original,guard,unchanged}=ready()
    const competing=review.issue(reviewer,evidence)
    assert.equal(review.confirm(reviewer,evidence,approval),'confirmed-existing')
    const closed=snapshot(guard)
    assert.throws(()=>review.confirm(reviewer,evidence,approval),ReviewConflict)
    assert.throws(()=>reviewBatchHold(root).confirm(reviewer,evidence,competing),ReviewConflict)
    assert.throws(()=>review.issue(reviewer,evidence),ReviewConflict)
    assert.deepEqual(retryReservation(root,staffA,intent),original)
    assert.deepEqual(retryReservation(root,staffB,intent),{status:'review'})
    const book=reservationBook(root,staffB)
    assert.equal(book.entries.length,1)
    assert.equal(book.entries[0].owner,staffA.id)
    assert.equal(book.view('standard').plan.ready.length,0)
    assert.equal(book.reserve(selection,intent.operationId),'conflict')
    assert.equal(book.reserve(selection),'conflict')
    assert.equal(book.reserve({...selection,key:'[["SIM-1200","SIM-80"]]'}),'conflict')
    assert.deepEqual(snapshot(guard),closed)
    unchanged()
    assert.equal(book.reserve(book.view('first').selection),'reserved')
    assert.equal(book.entries.length,2)
    assert.deepEqual(retryReservation(root,staffA,intent),original)
  })

  it('rejects the first approval after a second rollback of the same reservation',()=>{
    const {root,register,review,evidence,approval,intent,original}=ready()
    assert.equal(review.confirm(reviewer,evidence,approval),'confirmed-existing')
    const offline=mkdtempSync(join(tmpdir(),'yls-batch-again-'))
    const paths=[join(root,'reservations'),register]
    paths.forEach((dir,i)=>{
      for(const name of ['0001.record','0001.seal']) renameSync(join(dir,name),join(offline,i+'-'+name))
    })
    assert.throws(()=>retryReservation(root,staffA,intent),BatchReviewRequired)
    paths.forEach((dir,i)=>{
      for(const name of ['0001.record','0001.seal']) cpSync(join(offline,i+'-'+name),join(dir,name),{force:false,errorOnExist:true})
    })
    assert.throws(()=>review.issue(reviewer,evidence),ReviewConflict)
    assert.throws(()=>review.confirm(reviewer,evidence,approval),ReviewConflict)
    const fresh=review.evidence(reviewer)
    assert.notEqual(fresh.body.hold,evidence.body.hold)
    assert.throws(()=>review.confirm(reviewer,fresh,approval),ReviewConflict)
    assert.equal(review.confirm(reviewer,fresh,review.issue(reviewer,fresh)),'confirmed-existing')
    assert.deepEqual(retryReservation(root,staffA,intent),original)
  })

  it('retains a verifiable decision and blocks access if the confirmation is altered',()=>{
    const {root,desk,review,evidence,approval,unchanged}=ready()
    review.confirm(reviewer,evidence,approval)
    const path=join(desk,'confirmed')
    const original=JSON.parse(readFileSync(path,'utf8'))
    assert.equal(original.body.approval.body.id,approval.body.id)
    assert.equal(original.body.approval.body.evidence,fingerprint(JSON.stringify(evidence)))
    writeFileSync(path,JSON.stringify({...original,seal:'0'.repeat(64)}))
    assert.throws(()=>reservationBook(root,staffA),ReviewConflict)
    assert.throws(()=>review.confirm(reviewer,evidence,approval),ReviewConflict)
    unchanged()
  })
})
