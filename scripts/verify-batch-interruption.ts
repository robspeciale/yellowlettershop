// Offline rehearsal. The app and the first confirmation worker must actually exit.
import { strict as assert } from 'node:assert'
import { existsSync, readFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { ReviewConflict } from '@/lib/reconciliation/journal'
import { checkpointPath, reviewBatchHold, staffA } from '../tests/orders/smart-reservation'
import { beforeBatchReservation, snapshot } from '../tests/orders/smart-reservation-backup'
import { batchReviewer as first, secondBatchReviewer as second } from '../tests/orders/smart-reservation-resolution'
import { runApp } from './rollover-app'

async function main() {
  assert.equal(process.env.NODE_ENV,'test')
  const {root,register,selection,intent,restoreBoth}=beforeBatchReservation()
  const ids=['SIM-1200','SIM-140','SIM-80']
  const pids=new Set<number>()
  async function launch(stage:'batch-save'|'batch-replay'|'batch-recover') {
    const {pid,result}=await runApp(root,stage)
    assert(!pids.has(pid))
    pids.add(pid)
    console.log(stage,'PID',pid)
    return result
  }

  const original=await launch('batch-save')
  const receipt=JSON.parse(readFileSync(join(register,'0001.record'),'utf8'))
  const {reservationId}=receipt
  assert.deepEqual(receipt,{...intent,owner:staffA.id,reservationId})
  assert.deepEqual(original,{status:'recovered',reservationId,ids})
  const {unchanged,returnCopy}=restoreBoth()
  const hold={code:'BATCH_RESERVATION_REVIEW_REQUIRED',staffReviewRequired:true}
  assert.deepEqual(await launch('batch-replay'),{...hold,reason:'rollback'})
  returnCopy('acceptance')
  returnCopy('app')

  const review=reviewBatchHold(root)
  const evidence=review.evidence(first)
  const approval=review.issue(first,evidence)
  const pid=review.interrupt(first,evidence,approval)
  assert(!pids.has(pid))
  pids.add(pid)
  const guard=checkpointPath(root)
  const desk=guard+'.staff-0001-1'
  const spent=readFileSync(join(desk,'spent'),'utf8')
  const used=JSON.parse(spent).body
  assert.equal(used.pid,pid)
  assert.deepEqual(used.approval,approval)
  assert.deepEqual(used.evidence,evidence)
  assert(!existsSync(join(desk,'confirmed')))
  console.log('First worker exited after consuming the approval. PID',pid)
  const interrupted=snapshot(guard)
  assert.deepEqual(await launch('batch-recover'),{...hold,reason:'held'})
  assert.deepEqual(await launch('batch-replay'),{...hold,reason:'held'})
  const {recovery}=reviewBatchHold(root)
  assert.throws(()=>review.confirm(first,evidence,approval),ReviewConflict)
  assert.throws(()=>recovery.evidence(first),ReviewConflict)
  assert.throws(()=>recovery.issue(second,evidence),ReviewConflict)
  const fresh=recovery.evidence(second)
  assert.equal(fresh.body.reservationId,reservationId)
  assert.deepEqual(fresh.body.ids,ids)
  assert.notEqual(fresh.body.id,evidence.body.id)
  const replacement=recovery.issue(second,fresh)
  assert.notEqual(replacement.body.id,approval.body.id)
  assert.notEqual(replacement.body.reviewer,approval.body.reviewer)
  assert.throws(()=>recovery.confirm(first,fresh,replacement),ReviewConflict)
  assert.throws(()=>recovery.confirm(second,evidence,replacement),ReviewConflict)
  assert.throws(()=>recovery.confirm(second,fresh,approval),ReviewConflict)
  assert.deepEqual(snapshot(guard),interrupted)
  unchanged()
  assert.equal(recovery.confirm(second,fresh,replacement),'confirmed-existing')
  const closed=snapshot(guard)
  const stop=join(desk+'.second','stop')
  renameSync(stop,stop+'.offline')
  try {
    assert.deepEqual(await launch('batch-recover'),{...hold,reason:'confirmation'})
  } finally { renameSync(stop+'.offline',stop) }
  assert.deepEqual(await launch('batch-recover'),original)
  assert.throws(()=>reviewBatchHold(root).confirm(first,evidence,approval),ReviewConflict)
  assert.throws(()=>reviewBatchHold(root).recovery.confirm(second,fresh,replacement),ReviewConflict)
  assert.deepEqual(await launch('batch-replay'),{
    entries:[{owner:staffA.id,key:selection.key,ids}],original:selection,
    retries:['conflict','conflict','conflict'],ready:0,excluded:ids,selectable:false,liveRelease:false,
  })
  assert.deepEqual(snapshot(guard),closed)
  assert.equal(readFileSync(join(desk,'spent'),'utf8'),spent)
  assert(!existsSync(join(desk,'confirmed')))
  assert.deepEqual(JSON.parse(readFileSync(join(desk+'.second','confirmed'),'utf8')).body.approval,replacement)
  unchanged()
  console.log('Second reviewer confirmed the original 1,420 pieces once. Both approvals and all duplicate reservations blocked on replay.')
}

void main().catch(error=>{
  console.error(error instanceof Error?error.name+' '+error.stack?.split('\n').find(line=>line.includes(' at ')):'Failed check')
  process.exitCode=1
})
