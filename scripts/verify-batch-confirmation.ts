import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { batchRoot, reservationBook, staffA, staffB } from '../tests/orders/smart-reservation'
import { runApp } from './rollover-app'

async function main() {
  const root=batchRoot()
  const dir=join(root,'reservations')
  const files=()=>readdirSync(dir).sort().map(name=>[name,readFileSync(join(dir,name))])
  const ids=['SIM-1200','SIM-140','SIM-80']
  const {selection}=reservationBook(root,staffA).view('standard')
  const intent={...selection,operationId:randomUUID()}
  const request=JSON.stringify(intent)
  const path=join(root,'intent.json')
  writeFileSync(path,request,{flag:'wx',mode:0o600})

  const stopped=await runApp(root,'batch-interrupt')
  assert.equal(stopped.result,null)
  // Prove the save predates any retry. The reviewer never receives this
  // independent observation or a server-generated ID in the request.
  const saved=files()
  assert.deepEqual(saved.map(([name])=>name),['0000.start','0001.record','0001.seal'])
  const original=JSON.parse(readFileSync(join(dir,'0001.record'),'utf8'))
  const {reservationId}=original
  assert.equal(typeof reservationId,'string')
  assert(!request.includes(reservationId))
  assert.deepEqual(original,{...intent,owner:staffA.id,reservationId})
  const single=[{owner:staffA.id,key:selection.key,ids}]
  assert.deepEqual(reservationBook(root,staffA).entries,single)
  console.log('Interrupted PID',stopped.pid,'after one complete save, before response headers.')

  const pids=new Set([stopped.pid])
  for(let retry=1;retry<=2;retry++) {
    assert.equal(readFileSync(path,'utf8'),request)
    const {pid,result}=await runApp(root,'batch-recover')
    assert(!pids.has(pid))
    pids.add(pid)
    assert.deepEqual(result,{status:'recovered',reservationId,ids})
    assert.equal(readFileSync(path,'utf8'),request)
    assert.deepEqual(reservationBook(root,staffA).entries,single)
    assert.deepEqual(files(),saved)
    console.log('Retry',retry,'PID',pid,'received the original reference and three orders over HTTP.')
  }
  assert.equal(reservationBook(root,staffB).reserve(selection),'conflict')
  assert.deepEqual(files(),saved)
  console.log('One 1,420-piece reservation. One owner. Identical files. Competing reservation blocked.')
}

main().catch(error=>{console.error(error);process.exitCode=1})
