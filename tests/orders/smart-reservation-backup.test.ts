import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, describe, it } from 'mocha'
import { fingerprint } from '@/lib/reconciliation/journal'
import { reservationBook, retryReservation, staffA, staffB } from './smart-reservation'
import { exerciseBatch, exerciseConfirmation } from './smart-reservation-app'
import { beforeBatchReservation, snapshot } from './smart-reservation-backup'

describe('Smart Batch Planner · restoring a pre-reservation app backup',()=>{
  const original=process.env.NODE_ENV
  before(()=>{ Object.assign(process.env,{NODE_ENV:'test'}) })
  after(()=>{
    if(original===undefined) Reflect.deleteProperty(process.env,'NODE_ENV')
    else Object.assign(process.env,{NODE_ENV:original})
  })

  for(const first of ['retry','duplicate']) {
    it('retains exactly one external acceptance with '+first+' first after restore',async()=>{
      const {root,selection,intent,restore}=beforeBatchReservation()
      const original=exerciseConfirmation(root,'batch-save')
      const unchanged=restore()
      function retry() {
        assert.deepEqual(exerciseConfirmation(root,'batch-recover'),original)
        assert.deepEqual(retryReservation(root,staffB,intent),{status:'review'})
        assert.deepEqual(retryReservation(root,staffA,{...intent,operationId:randomUUID()}),{status:'review'})
        unchanged()
      }
      async function duplicate() {
        const replay=await exerciseBatch(root,'batch-replay')
        const ids=['SIM-1200','SIM-140','SIM-80']
        assert.deepEqual(replay.entries,[{owner:staffA.id,key:selection.key,ids}])
        assert.deepEqual(replay.excluded,ids)
        assert.deepEqual(replay.retries,['conflict','conflict','conflict'])
        assert.equal(replay.liveRelease,false)
        for(const staff of [staffA,staffB]) {
          assert.equal(reservationBook(root,staff).reserve(selection,intent.operationId),'conflict')
        }
        unchanged()
      }
      if(first==='retry') retry()
      await duplicate()
      retry()
      await duplicate()
    })
  }

  it('refreshes stale views and protects the independent slot without locking unrelated orders',()=>{
    const {root,selection,intent,restore}=beforeBatchReservation()
    const prior=reservationBook(root,staffB)
    const original=exerciseConfirmation(root,'batch-save')
    const beforeRestore=reservationBook(root,staffB)
    const other=beforeRestore.view('first').selection
    const unchanged=restore()
    assert.equal(prior.view('standard').plan.ready.length,0)
    assert.deepEqual(prior.entries,beforeRestore.entries)
    assert.equal(prior.reserve(selection),'conflict')
    assert.equal(beforeRestore.reserve(other),'conflict')
    unchanged()
    const fresh=reservationBook(root,staffB)
    assert.equal(fresh.reserve(other,intent.operationId),'conflict')
    unchanged()
    assert.equal(fresh.reserve(other),'reserved')
    const again=reservationBook(root,staffA)
    assert.deepEqual(again.entries.map(row=>row.ids),[['SIM-1200','SIM-140','SIM-80'],['SIM-1','SIM-2113']])
    assert.deepEqual(retryReservation(root,staffA,intent),original)
    assert.equal(again.reserve(selection),'conflict')
  })

  it('blocks a revised, partially overlapping plan without taking the new order',()=>{
    const {root,restore}=beforeBatchReservation()
    const a=reservationBook(root,staffA)
    const pending=a.view('pending').selection
    const revised=a.view('validated').selection
    assert.equal(a.reserve(pending),'reserved')
    const unchanged=restore()
    const b=reservationBook(root,staffB)
    assert.equal(b.reserve(revised),'conflict')
    assert.deepEqual(b.view('validated').plan.ready.map(row=>row.id),['SIM-95'])
    unchanged()
  })

  for(const fault of ['missing','incomplete','altered','foreign']) {
    it('stops on '+fault+' independent evidence after the app is restored',()=>{
      const {root,register,selection,intent,restore}=beforeBatchReservation()
      exerciseConfirmation(root,'batch-save')
      restore()
      const record=join(register,'0001.record')
      const app=snapshot(root)
      if(fault==='missing') renameSync(register,register+'-offline')
      if(fault==='incomplete') renameSync(record,register+'-offline-record')
      if(fault==='altered') writeFileSync(record,readFileSync(record,'utf8').replace('SIM-A','SIM-B'))
      if(fault==='foreign') {
        const other=beforeBatchReservation()
        exerciseConfirmation(other.root,'batch-save')
        renameSync(register,register+'-offline')
        renameSync(other.register,register)
      }
      assert.throws(()=>reservationBook(root,staffB).reserve(selection),/staff review/)
      assert.throws(()=>retryReservation(root,staffA,intent),/staff review/)
      assert.deepEqual(snapshot(root),app)
    })
  }

  it('requires the final independent receipt even when the app has a complete pair',()=>{
    const {root,register,intent}=beforeBatchReservation()
    exerciseConfirmation(root,'batch-save')
    renameSync(join(register,'0001.record'),register+'-offline-record')
    assert.throws(()=>retryReservation(root,staffA,intent),/staff review/)
    assert.throws(()=>reservationBook(root,staffA),/staff review/)
  })

  it('rejects a local receipt that disagrees with acceptance even with a valid local integrity check',()=>{
    const {root,intent}=beforeBatchReservation()
    exerciseConfirmation(root,'batch-save')
    const dir=join(root,'reservations')
    const record=join(dir,'0001.record')
    const value=readFileSync(record,'utf8').replace('SIM-A','SIM-B')
    writeFileSync(record,value)
    writeFileSync(join(dir,'0001.seal'),fingerprint(readFileSync(join(dir,'0000.start'),'utf8')+value))
    assert.throws(()=>retryReservation(root,staffA,intent),/staff review/)
    assert.throws(()=>reservationBook(root,staffB),/staff review/)
  })
})
