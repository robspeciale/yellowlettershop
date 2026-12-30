import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import fs, { cpSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mock } from 'node:test'
import { after, before, describe, it } from 'mocha'
import { fingerprint } from '@/lib/reconciliation/journal'
import { acceptancePath, batchRoot, BatchReviewRequired, checkpointPath,
  reservationBook, retryReservation, staffA, staffB } from './smart-reservation'
import { exerciseConfirmation } from './smart-reservation-app'
import { beforeBatchReservation, snapshot } from './smart-reservation-backup'

function held(action:()=>unknown,reason:BatchReviewRequired['reason']) {
  assert.throws(action,(error:unknown)=>error instanceof BatchReviewRequired &&
    error.code==='BATCH_RESERVATION_REVIEW_REQUIRED' && error.reason===reason)
}

describe('Smart Batch Planner · rollback of both reservation histories',()=>{
  const original=process.env.NODE_ENV
  before(()=>{ Object.assign(process.env,{NODE_ENV:'test'}) })
  after(()=>{
    if(original===undefined) Reflect.deleteProperty(process.env,'NODE_ENV')
    else Object.assign(process.env,{NODE_ENV:original})
  })

  for(const first of ['stale writer','cached duplicate','fresh read','retry','stale view','stale entries']) {
    it('detects rollback on first access ('+first+') and holds both reviewers through return of evidence',()=>{
      const {root,selection,intent,restoreBoth}=beforeBatchReservation()
      const guard=checkpointPath(root)
      const earlier=reservationBook(root,staffB)
      const unrelated=earlier.view('first').selection
      exerciseConfirmation(root,'batch-save')
      const later=reservationBook(root,staffA)
      const committed=snapshot(guard)
      const {unchanged,returnCopy}=restoreBoth()
      assert.deepEqual(snapshot(guard),committed)
      // Invalid callers cannot inspect or change the checkpoint.
      assert.throws(()=>reservationBook(root,{...staffA,verified:false}),{name:'ZodError'})
      assert.throws(()=>retryReservation(root,{...staffB,workspace:'SIM-OTHER'},intent),{name:'ZodError'})
      assert.deepEqual(snapshot(guard),committed)
      const attempts:Record<string,()=>unknown>={
        'stale writer':()=>earlier.reserve(selection),
        'cached duplicate':()=>later.reserve(selection,intent.operationId),
        'fresh read':()=>reservationBook(root,staffA),
        'retry':()=>retryReservation(root,staffA,intent),
        'stale view':()=>earlier.view('standard'),
        'stale entries':()=>later.entries,
      }
      held(attempts[first],'rollback')
      const expected=new Map(committed)
      expected.set('0001.review-required',committed.get('0001.committed')!)
      expected.delete('0001.committed')
      for(const restore of [null,'app','acceptance'] as const) {
        if(restore) returnCopy(restore)
        for(const attempt of Object.values(attempts)) held(attempt,'held')
        held(()=>earlier.reserve(unrelated,randomUUID()),'held')
        held(()=>reservationBook(root,staffB).reserve(selection),'held')
        assert.deepEqual(snapshot(guard),expected)
        unchanged()
      }
      // A lost hold marker must not grant a new reservation or a confirmation.
      renameSync(join(guard,'0001.review-required'),guard+'-offline-marker')
      held(()=>reservationBook(root,staffB),'incomplete')
      held(()=>retryReservation(root,staffA,intent),'incomplete')
      unchanged()
    })
  }

  it('reports the same hold if another reviewer detects rollback while the marker is being opened',()=>{
    const {root,restoreBoth}=beforeBatchReservation()
    exerciseConfirmation(root,'batch-save')
    const {unchanged}=restoreBoth()
    const marker=join(checkpointPath(root),'0001.committed')
    const read=fs.readFileSync
    let intervened=false
    const hook=mock.method(fs,'readFileSync',(...args:Parameters<typeof read>)=>{
      if(args[0]===marker && !intervened) {
        intervened=true
        held(()=>reservationBook(root,staffB),'rollback')
      }
      return read(...args)
    })
    try {
      held(()=>reservationBook(root,staffA),'held')
      assert(intervened)
      unchanged()
    } finally { hook.mock.restore() }
  })

  it('detects losing the second reservation even though both histories still contain the first',()=>{
    const root=batchRoot()
    const register=acceptancePath(root)
    const guard=checkpointPath(root)
    const a=reservationBook(root,staffA)
    assert.equal(a.reserve(a.view('standard').selection),'reserved')
    const scratch=mkdtempSync(join(tmpdir(),'yls-batch-two-'))
    const options={recursive:true,force:false,errorOnExist:true}
    const stores=[root,register]
    const saved=stores.map(snapshot)
    stores.forEach((path,i)=>cpSync(path,join(scratch,'before-'+i),options))
    const b=reservationBook(root,staffB)
    const other=b.view('first').selection
    assert.equal(b.reserve(other),'reserved')
    assert.equal(b.entries.length,2)
    const committed=snapshot(guard)
    assert(committed.has('0002.committed'))
    stores.forEach((path,i)=>{
      renameSync(path,join(scratch,'after-'+i))
      cpSync(join(scratch,'before-'+i),path,options)
    })
    assert.deepEqual(stores.map(snapshot),saved)
    held(()=>b.reserve(other),'rollback')
    held(()=>reservationBook(root,staffA),'held')
    assert.deepEqual(stores.map(snapshot),saved)
    const result=snapshot(guard)
    assert.deepEqual(result.get('0002.review-required'),committed.get('0002.committed'))
    assert.deepEqual(result.get('0001.committed'),committed.get('0001.committed'))
  })

  it('detects a different valid acceptance history of the same length',()=>{
    const {root,register,restore}=beforeBatchReservation()
    exerciseConfirmation(root,'batch-save')
    restore()
    const file=join(register,'0001.record')
    const changed=readFileSync(file,'utf8').replace('SIM-A','SIM-B')
    writeFileSync(file,changed)
    writeFileSync(join(register,'0001.seal'),fingerprint(fingerprint(register)+changed))
    const before=snapshot(register)
    held(()=>reservationBook(root,staffB),'mismatch')
    held(()=>reservationBook(root,staffA),'held')
    assert.deepEqual(snapshot(register),before)
  })

  for(const fault of ['missing','foreign','incomplete','altered','pending']) {
    it('requires review for checkpoint problems ('+fault+') without rebuilding from the restored stores',()=>{
      const {root,intent,restoreBoth}=beforeBatchReservation()
      const guard=checkpointPath(root)
      exerciseConfirmation(root,'batch-save')
      const {unchanged}=restoreBoth()
      if(fault==='missing' || fault==='foreign') renameSync(guard,guard+'-offline')
      if(fault==='foreign') renameSync(checkpointPath(batchRoot()),guard)
      if(fault==='incomplete') renameSync(join(guard,'0001.committed'),guard+'-offline-marker')
      if(fault==='pending') renameSync(join(guard,'0001.committed'),join(guard,'0001.pending'))
      if(fault==='altered') writeFileSync(join(guard,'0001.intent'),'0'.repeat(64))
      const reason=fault==='incomplete' || fault==='pending'?'incomplete':'checkpoint'
      held(()=>retryReservation(root,staffA,intent),reason)
      held(()=>reservationBook(root,staffB),reason)
      unchanged()
    })
  }
})
