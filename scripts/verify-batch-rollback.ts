import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { checkpointPath, staffA } from '../tests/orders/smart-reservation'
import { beforeBatchReservation, snapshot } from '../tests/orders/smart-reservation-backup'
import { runApp } from './rollover-app'

async function main() {
  const {root,register,intent,restoreBoth}=beforeBatchReservation()
  const guard=checkpointPath(root)
  const pids=new Set<number>()
  async function launch(stage:'batch-save'|'batch-replay'|'batch-recover') {
    const {pid,result}=await runApp(root,stage)
    assert(!pids.has(pid))
    pids.add(pid)
    console.log(stage,'PID',pid)
    return result
  }

  const saved=await launch('batch-save')
  const record=JSON.parse(readFileSync(join(register,'0001.record'),'utf8'))
  assert.equal(typeof record.reservationId,'string')
  assert.notEqual(record.reservationId,intent.operationId)
  assert.deepEqual(record,{...intent,owner:staffA.id,reservationId:record.reservationId})
  assert.deepEqual(saved,{status:'recovered',reservationId:record.reservationId,ids:['SIM-1200','SIM-140','SIM-80']})
  const posted=snapshot(guard)
  assert.deepEqual([...posted.keys()],['0000.start','0001.committed','0001.intent'])
  assert.deepEqual(posted.get('0001.intent'),readFileSync(join(register,'0001.seal')))
  const {unchanged,returnCopy}=restoreBoth()
  assert.deepEqual(snapshot(guard),posted)
  assert.deepEqual([...snapshot(root).keys()],['intent.json','reservations/0000.start'])
  assert.deepEqual([...snapshot(register).keys()],['0000.start'])
  console.log('Both pre-save histories restored. No receipts. Checkpoint survived.')

  const expected=new Map(posted)
  expected.set('0001.review-required',posted.get('0001.committed')!)
  expected.delete('0001.committed')
  async function requireHold(stage:Parameters<typeof launch>[0],reason:'rollback'|'held'='held') {
    assert.deepEqual(await launch(stage),{code:'BATCH_RESERVATION_REVIEW_REQUIRED',reason,staffReviewRequired:true})
    unchanged()
    assert.deepEqual(snapshot(guard),expected)
  }
  await requireHold('batch-save','rollback')
  await requireHold('batch-recover')
  await requireHold('batch-replay')
  returnCopy('acceptance')
  await requireHold('batch-recover')
  returnCopy('app')
  await requireHold('batch-save')
  assert.equal(pids.size,6)
  console.log('Five fresh processes required staff review. Returning both current copies did not clear the hold.')
  console.log('No new assignment, confirmation or change to either history on any attempt.')
}

main().catch(error=>{console.error(error);process.exitCode=1})
