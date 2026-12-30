// Two independent test workers receive the same decision. No customer or supplier services.
import { strict as assert } from 'node:assert'
import { fork } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ReviewConflict } from '@/lib/reconciliation/journal'
import { beforeBatchReservation, snapshot } from '../tests/orders/smart-reservation-backup'
import { checkpointPath, reviewBatchHold, staffA, staffB } from '../tests/orders/smart-reservation'
import { batchReviewer } from '../tests/orders/smart-reservation-resolution'
import { runApp } from './rollover-app'

assert.equal(process.env.NODE_ENV,'test')
async function participant() {
  assert(process.send && process.connected)
  const review=reviewBatchHold(process.argv[3])
  process.send('ready')
  const [request]=await once(process,'message')
  try {
    process.send(review.confirm(batchReviewer,request.evidence,request.approval))
  } catch(error) {
    if(!(error instanceof ReviewConflict)) throw error
    process.send('blocked')
  }
  process.disconnect()
}

async function compete(root:string,evidence:object,approval:object) {
  const env:NodeJS.ProcessEnv={NODE_ENV:'test'}
  for(const key of ['PATH','SystemRoot','TEMP','TMP','TMPDIR','WINDIR','SYSTEMDRIVE']) {
    if(process.env[key]) env[key]=process.env[key]
  }
  const options={env,execArgv:['-r',join(__dirname,'../tests/setup/register.js')],
    stdio:['ignore','ignore','inherit','ipc'] as ('ignore'|'inherit'|'ipc')[],timeout:60000,windowsHide:true}
  const workers=[1,2].map(()=>fork(__filename,['--participant',root],options))
  // Only the first event argument is the message. Node can also provide a handle.
  const ready=Promise.all(workers.map(async worker=>(await once(worker,'message'))[0]))
  const results=Promise.all(workers.map(async worker=>{
    const messages:unknown[]=[]
    worker.on('message',message=>messages.push(message))
    const [code]=await once(worker,'close')
    assert.equal(code,0)
    assert.equal(messages.length,2)
    return messages[1]
  }))
  const started=await Promise.race([ready,results])
  assert.deepEqual(started,['ready','ready'])
  for(const worker of workers) worker.send({evidence,approval})
  assert.deepEqual((await results).sort(),['blocked','confirmed-existing'])
  console.log('One approval consumed once across two competing processes.')
}

async function main() {
  const {root,register,restoreBoth,selection,intent}=beforeBatchReservation()
  const ids=['SIM-1200','SIM-140','SIM-80']
  const pids=new Set<number>()
  async function launch(stage:'batch-save'|'batch-replay'|'batch-recover') {
    const {pid,result}=await runApp(root,stage)
    assert(!pids.has(pid))
    pids.add(pid)
    console.log(stage,'PID',pid)
    return result
  }
  const saved=await launch('batch-save')
  const original=JSON.parse(readFileSync(join(register,'0001.record'),'utf8'))
  const {reservationId}=original
  assert.deepEqual(original,{...intent,owner:staffA.id,reservationId})
  assert.deepEqual(saved,{status:'recovered',reservationId,ids})
  const {unchanged,returnCopy}=restoreBoth()
  const hold={code:'BATCH_RESERVATION_REVIEW_REQUIRED',staffReviewRequired:true}
  assert.deepEqual(await launch('batch-replay'),{...hold,reason:'rollback'})
  unchanged()
  const review=reviewBatchHold(root)
  returnCopy('acceptance')
  assert.throws(()=>review.evidence(batchReviewer),ReviewConflict)
  returnCopy('app')
  const evidence=review.evidence(batchReviewer)
  assert.equal(evidence.body.reservationId,reservationId)
  assert.deepEqual(evidence.body.ids,ids)
  const approval=review.issue(batchReviewer,evidence)
  assert.deepEqual(await launch('batch-recover'),{...hold,reason:'held'})
  assert.throws(()=>review.confirm(staffB,evidence,approval),ReviewConflict)
  assert.throws(()=>review.confirm(batchReviewer,{...evidence,body:{...evidence.body,ids:ids.slice(1)}},approval),ReviewConflict)
  unchanged()
  await compete(root,evidence,approval)
  const checkpoint=snapshot(checkpointPath(root))
  assert.deepEqual(await launch('batch-recover'),saved)
  assert.throws(()=>reviewBatchHold(root).confirm(batchReviewer,evidence,approval),ReviewConflict)
  assert.deepEqual(await launch('batch-replay'),{
    entries:[{owner:staffA.id,key:selection.key,ids}],original:selection,
    retries:['conflict','conflict','conflict'],ready:0,excluded:ids,selectable:false,liveRelease:false,
  })
  unchanged()
  assert.deepEqual(snapshot(checkpointPath(root)),checkpoint)
  console.log('One original reservation for 1,420 pieces. Same owner, reference and files. All duplicates blocked.')
}

void (process.argv[2]==='--participant'?participant():main()).catch(error=>{
  console.error(error instanceof Error?error.name+': '+error.stack?.split('\n').find(line=>line.includes(' at ')):'Failed check')
  process.exitCode=1
})
