import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeBatchReservation } from '../tests/orders/smart-reservation-backup'
import { reservationBook, staffA, staffB } from '../tests/orders/smart-reservation'
import { runApp } from './rollover-app'

async function main() {
  const {root,register,selection,intent,restore}=beforeBatchReservation()
  const ids=['SIM-1200','SIM-140','SIM-80']
  const single=[{owner:staffA.id,key:selection.key,ids}]
  const pids=new Set<number>()
  async function launch(stage:'batch-save'|'batch-replay'|'batch-recover') {
    const {pid,result}=await runApp(root,stage)
    assert(!pids.has(pid))
    pids.add(pid)
    console.log(stage,'PID',pid)
    return result
  }

  const earlier=reservationBook(root,staffB)
  const confirmation=await launch('batch-save')
  assert(confirmation && typeof confirmation==='object' && 'reservationId' in confirmation)
  const {reservationId}=confirmation
  assert.equal(typeof reservationId,'string')
  assert.notEqual(reservationId,intent.operationId)
  const accepted=JSON.parse(readFileSync(join(register,'0001.record'),'utf8'))
  assert.deepEqual(accepted,{...intent,owner:staffA.id,reservationId})
  assert.deepEqual(confirmation,{status:'recovered',reservationId,ids})
  assert.deepEqual(reservationBook(root,staffA).entries,single)
  const unchanged=restore()
  console.log('Restored the entire pre-save app folder. Zero local receipts and one independent acceptance.')

  // Attempt fresh assignments first. A prior lookup must not be required
  // to restore the block or write a replacement receipt.
  const replay=await launch('batch-replay')
  assert.deepEqual(replay,{entries:single,original:selection,retries:['conflict','conflict','conflict'],
    ready:0,excluded:ids,selectable:false,liveRelease:false})
  unchanged()
  assert.equal(earlier.reserve(selection),'conflict')
  assert.equal(reservationBook(root,staffA).reserve(selection,intent.operationId),'conflict')
  unchanged()
  assert.deepEqual(await launch('batch-recover'),confirmation)
  unchanged()
  assert.deepEqual(await launch('batch-replay'),replay)
  unchanged()
  console.log('Recovered the original reference. Both staff and the overlapping plan were blocked before and after retry.')
  console.log('One owner for 1,420 pieces. Restored app and independent files stayed byte-identical.')
}

main().catch(error=>{console.error(error);process.exitCode=1})
