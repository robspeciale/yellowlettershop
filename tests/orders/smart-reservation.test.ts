import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, describe, it } from 'mocha'
import { batchRoot, reservationBook, retryReservation, staffA, staffB } from './smart-reservation'
import { exerciseBatch, exerciseConfirmation } from './smart-reservation-app'

function evidence(root:string) {
  const dir=join(root,'reservations')
  return readdirSync(dir).sort().map(name=>[name,readFileSync(join(dir,name),'utf8')])
}

describe('Smart Batch Planner · shared fictional reservations',()=>{
  const original=process.env.NODE_ENV
  before(()=>{ Object.assign(process.env,{NODE_ENV:'test'}) })
  after(()=>{
    if(original===undefined) Reflect.deleteProperty(process.env,'NODE_ENV')
    else Object.assign(process.env,{NODE_ENV:original})
  })

  for(const [winner,other] of [[staffA,staffB],[staffB,staffA]]) {
    it('protects the whole run when '+winner.id+' saves first and either reviewer retries',()=>{
      const root=batchRoot()
      const first=reservationBook(root,winner)
      const second=reservationBook(root,other)
      const {selection}=first.view('standard')
      assert.deepEqual(second.view('standard').selection,selection)
      assert.equal(first.reserve(selection),'reserved')
      const saved=evidence(root)
      assert.equal(second.reserve(selection),'conflict')
      assert.equal(first.reserve(selection),'conflict')
      for(const actor of [winner,other]) {
        const fresh=reservationBook(root,actor)
        assert.equal(fresh.reserve(selection),'conflict')
        const ids=['SIM-1200','SIM-140','SIM-80']
        assert.deepEqual(fresh.entries,[{owner:winner.id,ids,key:selection.key}])
        const {plan}=fresh.view('standard')
        assert.deepEqual(plan.excluded,ids)
        assert.deepEqual(plan.ready,[])
        assert.equal(plan.recommended.selectable,false)
        assert.equal(plan.liveRelease,false)
      }
      assert.deepEqual(evidence(root),saved)
    })
  }

  it('rehearses the same race and replay checks used by the Next.js processes',async()=>{
    const root=batchRoot()
    const [a,b]=await Promise.all([exerciseBatch(root,'batch-a'),exerciseBatch(root,'batch-b')])
    assert.deepEqual([a.status,b.status].sort(),['conflict','reserved'])
    const saved=evidence(root)
    const replay=await exerciseBatch(root,'batch-replay')
    assert.deepEqual(replay.retries,['conflict','conflict','conflict'])
    assert.deepEqual(evidence(root),saved)
  })

  it('recovers the saved confirmation repeatedly using only the pre-save request',()=>{
    const root=batchRoot()
    const {selection}=reservationBook(root,staffA).view('standard')
    const intent={...selection,operationId:randomUUID()}
    writeFileSync(join(root,'intent.json'),JSON.stringify(intent),{flag:'wx'})
    assert.equal(exerciseConfirmation(root,'batch-interrupt'),'reserved')
    const saved=evidence(root)
    assert.equal(saved.length,3)
    const {reservationId}=JSON.parse(saved[1][1])
    assert.equal(typeof reservationId,'string')
    assert.notEqual(reservationId,intent.operationId)
    const expected={status:'recovered',reservationId,ids:['SIM-1200','SIM-140','SIM-80']}
    for(let i=0;i<2;i++) {
      assert.deepEqual(exerciseConfirmation(root,'batch-recover'),expected)
      assert.deepEqual(evidence(root),saved)
    }
    assert.equal(reservationBook(root,staffA).reserve(selection,intent.operationId),'conflict')
    assert.equal(reservationBook(root,staffB).reserve(selection),'conflict')
    assert.deepEqual(evidence(root),saved)
  })

  it('requires the same authorized owner and complete original intent without leaking a reference',()=>{
    const root=batchRoot()
    const book=reservationBook(root,staffB)
    const {selection,plan}=book.view('standard')
    const intent={...selection,operationId:randomUUID()}
    assert.equal(book.reserve(selection,intent.operationId),'reserved')
    const saved=evidence(root)
    const alternative=plan.alternatives.find(item=>item.selectable && item.key!==selection.key)!
    for(const edit of [{operationId:randomUUID()},{queue:'first'},{key:alternative.key},{snapshot:'f'.repeat(64)}]) {
      assert.deepEqual(retryReservation(root,staffB,{...intent,...edit}),{status:'review'})
    }
    assert.deepEqual(retryReservation(root,staffA,intent),{status:'review'})
    assert.throws(()=>retryReservation(root,{...staffB,verified:false},intent))
    assert.throws(()=>retryReservation(root,{...staffB,workspace:'SIM-OTHER'},intent))
    assert.throws(()=>retryReservation(root,staffB,selection))
    assert.throws(()=>retryReservation(root,staffB,{...intent,owner:staffB.id}))
    assert.equal(retryReservation(root,staffB,intent).status,'recovered')
    assert.deepEqual(evidence(root),saved)
  })

  it('never creates a missing reservation or confirms incomplete or altered evidence',()=>{
    const root=batchRoot()
    const book=reservationBook(root,staffA)
    const {selection}=book.view('standard')
    const intent={...selection,operationId:randomUUID()}
    const empty=evidence(root)
    assert.deepEqual(retryReservation(root,staffA,intent),{status:'review'})
    assert.deepEqual(evidence(root),empty)
    assert.equal(book.reserve(selection,intent.operationId),'reserved')
    const record=join(root,'reservations','0001.record')
    const copy=batchRoot()
    writeFileSync(join(copy,'reservations','0001.seal'),readFileSync(join(root,'reservations','0001.seal')),{flag:'wx'})
    const partial=evidence(copy)
    assert.throws(()=>retryReservation(copy,staffA,intent),/staff review/)
    assert.deepEqual(evidence(copy),partial)
    const original=JSON.parse(readFileSync(record,'utf8'))
    writeFileSync(record,JSON.stringify({...original,reservationId:randomUUID()}))
    const altered=evidence(root)
    assert.throws(()=>retryReservation(root,staffA,intent),/staff review/)
    assert.deepEqual(evidence(root),altered)
  })

  it('blocks reused operation IDs across batches and finds the original after a later save',()=>{
    const root=batchRoot()
    const a=reservationBook(root,staffA)
    const {selection}=a.view('standard')
    const intent={...selection,operationId:randomUUID()}
    assert.equal(a.reserve(selection,intent.operationId),'reserved')
    const before=retryReservation(root,staffA,intent)
    assert.equal(before.status,'recovered')
    const b=reservationBook(root,staffB)
    const next=b.view('first').selection
    assert.equal(b.reserve(next,intent.operationId),'conflict')
    const second={...next,operationId:randomUUID()}
    assert.equal(b.reserve(next,second.operationId),'reserved')
    const saved=evidence(root)
    const later=retryReservation(root,staffB,second)
    assert.equal(later.status,'recovered')
    assert.notEqual(later.reservationId,before.reservationId)
    assert.deepEqual(retryReservation(root,staffA,intent),before)
    assert.deepEqual(evidence(root),saved)
  })

  it('blocks overlap across revised groups without reserving the newly validated customer',()=>{
    const root=batchRoot()
    const a=reservationBook(root,staffA)
    const b=reservationBook(root,staffB)
    const pending=a.view('pending')
    assert.deepEqual(pending.plan.forecast.map(row=>row.id),['SIM-95'])
    const updated=b.view('validated')
    assert.equal(updated.plan.recommended.runs.length,2)
    assert.equal(a.reserve(pending.selection),'reserved')
    const saved=evidence(root)
    assert.equal(b.reserve(updated.selection),'conflict')
    const fresh=reservationBook(root,staffB)
    assert.equal(fresh.reserve(updated.selection),'conflict')
    assert.deepEqual(fresh.view('validated').plan.ready.map(row=>row.id),['SIM-95'])
    assert.deepEqual(evidence(root),saved)
  })

  it('allows a disjoint run after refreshing and still rejects the first selection',()=>{
    const root=batchRoot()
    const a=reservationBook(root,staffA)
    const b=reservationBook(root,staffB)
    const standard=a.view('standard').selection
    const unrelated=b.view('first').selection
    assert.equal(a.reserve(standard),'reserved')
    assert.equal(b.reserve(unrelated),'conflict')
    const fresh=reservationBook(root,staffB)
    assert.equal(fresh.reserve(unrelated),'reserved')
    const again=reservationBook(root,staffA)
    assert.equal(again.reserve(standard),'conflict')
    assert.equal(again.entries.length,2)
    assert.deepEqual(again.entries[1].ids,['SIM-1','SIM-2113'])
    assert.equal(new Set(again.entries.flatMap(row=>row.ids)).size,5)
  })

  it('rejects stale evidence, invented groups and attempts to assign unapproved pieces',()=>{
    const root=batchRoot()
    const book=reservationBook(root,staffA)
    const {selection,plan}=book.view('standard')
    const invalid=plan.alternatives.find(option=>!option.selectable)!
    const saved=evidence(root)
    assert.equal(book.reserve({...selection,snapshot:'0'.repeat(64)}),'stale')
    assert.equal(book.reserve({...selection,key:'[["SIM-95"]]'}),'stale')
    assert.equal(book.reserve({...selection,key:invalid.key}),'stale')
    assert.equal(book.reserve({...selection,queue:'pending'}),'stale')
    assert.throws(()=>book.reserve({...selection,...{owner:'SIM-B'}}))
    assert.deepEqual(evidence(root),saved)
  })

  it('requires verified fictional staff and checks access again at reservation',()=>{
    const root=batchRoot()
    const actor={...staffA,verified:true}
    const book=reservationBook(root,actor)
    const {selection}=book.view('standard')
    const saved=evidence(root)
    for(const invalid of [{role:'member'},{workspace:'SIM-ELSEWHERE'},{id:'SIM-B'},{verified:false}]) {
      assert.throws(()=>reservationBook(root,{...staffA,...invalid}))
    }
    actor.verified=false
    assert.throws(()=>book.reserve(selection))
    assert.deepEqual(evidence(root),saved)
  })

  it('holds a partial write and refuses damaged ownership evidence after restart',()=>{
    const interrupted=batchRoot()
    writeFileSync(join(interrupted,'reservations','0001.seal'),'0'.repeat(64),{flag:'wx'})
    assert.throws(()=>reservationBook(interrupted,staffB),/staff review/)
    const root=batchRoot()
    const a=reservationBook(root,staffA)
    assert.equal(a.reserve(a.view('standard').selection),'reserved')
    const record=join(root,'reservations','0001.record')
    const text=readFileSync(record,'utf8')
    assert(!/SIM-STRIPE|customer|capturedCents|@/.test(text))
    writeFileSync(record,text.replace('SIM-A','SIM-B'))
    assert.throws(()=>reservationBook(root,staffB),/staff review/)
  })
})
