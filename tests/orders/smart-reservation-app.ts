import { strict as assert } from 'node:assert'
import { existsSync, lstatSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { pilotValidationPolicy } from '@/lib/orders/pilot-validation'
import { planQueue } from '@/lib/orders/smart-batch'
import { demoQueue } from '@/lib/orders/smart-batch-demo'
import { fingerprint } from '@/lib/reconciliation/journal'
import { reservationBook, reservationIntent, retryReservation, staffA, staffB,
  type BatchStage, type ConfirmationStage, type Selection } from './smart-reservation'

function checkClosed() {
  const {pilotOpen,paidValidation,freeMonthStarted}=pilotValidationPolicy
  assert.deepEqual([pilotOpen,paidValidation,freeMonthStarted],[false,false,false])
}

// Only the request prepared before the first submission survives on the
// simulated staff side. The reservation ID must come from the register.
export function exerciseConfirmation(root:string,stage:ConfirmationStage) {
  checkClosed()
  const book=reservationBook(root,staffA)
  const path=join(root,'intent.json')
  const stat=lstatSync(path)
  assert(stat.isFile() && stat.nlink===1 && stat.size<=1024)
  const intent=reservationIntent.parse(JSON.parse(readFileSync(path,'utf8')))
  if(stage!=='batch-recover') {
    const {plan,selection}=book.view('standard')
    assert.equal(plan.liveRelease,false)
    const {operationId,...prepared}=intent
    assert.deepEqual(prepared,selection)
    assert.equal(book.entries.length,0)
    assert.equal(plan.recommended.runs[0].quantity,1420)
    const result=book.reserve(prepared,operationId)
    if(stage==='batch-interrupt') return result
    assert.equal(result,'reserved')
  }
  const {plan}=book.view('standard')
  assert.equal(plan.liveRelease,false)
  const confirmation=retryReservation(root,staffA,intent)
  assert.equal(confirmation.status,'recovered')
  assert.equal(book.entries.length,1)
  assert.equal(plan.ready.length,0)
  assert.equal(plan.recommended.selectable,false)
  assert.deepEqual(plan.excluded,confirmation.ids)
  return confirmation
}

// Called from a single loopback request in each independent Next.js child.
export async function exerciseBatch(root:string,stage:BatchStage) {
  checkClosed()
  const actor=stage==='batch-b'?staffB:staffA
  const book=reservationBook(root,actor)
  const {plan,selection}=book.view('standard')
  assert.equal(plan.liveRelease,false)
  if(stage!=='batch-replay') {
    assert.equal(book.entries.length,0)
    assert(plan.recommended.selectable)
    assert.equal(plan.recommended.runs.length,1)
    assert.equal(plan.recommended.runs[0].quantity,1420)
    // Both app processes must have loaded the empty register before either
    // attempts the exclusive write. No assumed startup or scheduling order.
    const other=stage==='batch-a'?staffB:staffA
    mkdirSync(join(root,actor.id))
    const deadline=Date.now()+90_000
    while(!existsSync(join(root,other.id))) {
      assert(Date.now()<deadline,'Second reviewer did not reach the reservation barrier.')
      await delay(10)
    }
    return {actor:actor.id,selection,available:plan.ready.map(row=>row.id).sort(),
      status:book.reserve(selection)}
  }

  // Reconstruct the initial requests independently, without any parent state.
  const before=planQueue(demoQueue('standard'))
  const original:Selection={queue:'standard',snapshot:fingerprint(before.snapshot),key:before.recommended.key}
  const subset=before.alternatives.find(item=>item.selectable && item.waiting.length===1)
  assert(subset)
  const retries=[book.reserve(original),reservationBook(root,staffB).reserve(original),
    book.reserve({...original,key:subset.key})]
  return {entries:book.entries,original,retries,ready:plan.ready.length,excluded:plan.excluded,
    selectable:plan.recommended.selectable,liveRelease:plan.liveRelease}
}
