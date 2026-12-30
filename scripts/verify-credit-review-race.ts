// Two fresh test processes receive the same authenticated decision before either can use it.
import { strict as assert } from 'node:assert'
import { fork } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ReviewConflict } from '@/lib/reconciliation/journal'
import { CreditReviewRequired, registerPath } from '../tests/reconciliation/credit-register'
import { reviewer } from '../tests/reconciliation/credit-resolution'
import { secondReviewer } from '../tests/reconciliation/credit-recovery'
import { runStage } from '../tests/reconciliation/rollover-review'
import { newRoot } from '../tests/reconciliation/rollover-store'
import { exerciseSupplierCredit, reviewCreditHold } from '../tests/reconciliation/supplier-credit-review'
import evidence from '../tests/reconciliation/credit-evidence.json'
import fresh from '../tests/reconciliation/credit-recheck.json'

assert.equal(process.env.NODE_ENV,'test')
async function participant() {
  assert(process.send && process.connected)
  const review = reviewCreditHold(process.argv[3])
  process.send('ready')
  const [request] = await once(process,'message')
  try {
    const result = request.recovery
      ? review.recover(secondReviewer,request.response,request.approval)
      : review.confirm(reviewer,evidence,request.approval)
    assert.equal(result,'confirmed-existing')
    process.send('confirmed')
  } catch (error) {
    if (!(error instanceof ReviewConflict)) throw error
    process.send('blocked')
  }
  process.disconnect()
}

async function compete() {
  const root = newRoot()
  runStage(root,'december')
  runStage(root,'january')
  const dir = registerPath(root)
  const original = readFileSync(join(dir,'ready'))
  const {recorded,summary} = exerciseSupplierCredit(root,'credit')
  assert(recorded)
  const offline = mkdtempSync(join(tmpdir(),'yls-review-race-'))
  const files = ['consumed','accepted']
  for (const name of files) renameSync(join(dir,name),join(offline,name))
  writeFileSync(join(dir,'ready'),original,{flag:'wx',mode:0o600})
  assert.throws(()=>exerciseSupplierCredit(root,'credit'),CreditReviewRequired)
  renameSync(join(dir,'ready'),join(offline,'ready'))
  for (const name of files) renameSync(join(offline,name),join(dir,name))
  const review = reviewCreditHold(root)
  const recovery = process.argv[2]==='--interruption'
  if (recovery) assert.equal(review.interrupt(),'interrupted')
  const response = recovery ? review.recheck(fresh) : undefined
  const approval = recovery ? review.issueAgain(secondReviewer,response) : review.issue(reviewer,evidence)
  const env:NodeJS.ProcessEnv = {NODE_ENV:'test'}
  for (const name of ['PATH','SystemRoot','TEMP','TMP','TMPDIR','WINDIR','SYSTEMDRIVE']) {
    if (process.env[name]) env[name]=process.env[name]
  }
  const workers = [1,2].map(()=>fork(__filename,['--participant',root],{
    env,execArgv:['--require',join(__dirname,'../tests/setup/register.js')],
    stdio:['ignore','ignore','inherit','ipc'],timeout:60000,
  }))
  const results = workers.map(async child=>{
    const messages:unknown[] = []
    child.on('message',message=>messages.push(message))
    const [code] = await once(child,'close')
    assert.equal(code,0)
    assert.equal(messages.length,2)
    return messages[1]
  })
  const ready = workers.map(child=>once(child,'message'))
  const started = Promise.all(ready)
  const finished = Promise.all(results)
  // A child exiting before the barrier fails the check instead of counting as a refusal.
  const arrivals = await Promise.race([started,finished.then(()=>{throw Error('Reviewers exited before the barrier')})])
  // Node may include an unused IPC handle as the second event argument.
  assert.deepEqual(arrivals.map(([message])=>message),['ready','ready'])
  for (const child of workers) child.send({approval,recovery,response})
  assert.deepEqual((await finished).sort(),['blocked','confirmed'])
  for (const op of ['credit','credit-replay'] as const) {
    assert.deepEqual(exerciseSupplierCredit(root,op),{recorded:false,summary})
  }
  console.log(recovery ? 'Second reviewer' : 'Original reviewer',
    'used two YLS processes. One confirmation, one refusal and zero new credits.')
}

const run = process.argv[2]==='--participant' ? participant : compete
run().catch(error=>{
  const locations = error instanceof Error ? error.stack?.match(/[\w-]+\.ts:\d+/g)?.slice(0,5) : []
  console.error(error instanceof Error ? error.name : 'Review failed',(error as NodeJS.ErrnoException).code,locations)
  process.exitCode=1
})
