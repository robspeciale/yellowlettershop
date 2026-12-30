// Only the supervisor that started this disposable worker can observe its exit.
// Never infer a stopped writer from a timeout, an absent reply or a pending file.
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { requireReview } from '../reconciliation/credit-resolution'

const stoppedAfterSpend=87
const mode='--interrupt-batch-confirmation'

export function stopAfterSpend(root:string,evidence:object,approval:object) {
  requireReview(process.env.NODE_ENV==='test')
  const env:NodeJS.ProcessEnv={NODE_ENV:'test'}
  for(const key of ['PATH','SystemRoot','TEMP','TMP','TMPDIR','WINDIR','SYSTEMDRIVE']) {
    if(process.env[key]) env[key]=process.env[key]
  }
  const child=spawnSync(process.execPath,['-r',join(__dirname,'../setup/register.js'),__filename,mode,root],{
    input:JSON.stringify({evidence,approval}),env,windowsHide:true,timeout:60000,stdio:['pipe','ignore','inherit'],
  })
  if(child.error) throw child.error
  requireReview(child.status===stoppedAfterSpend && !child.signal && child.pid>0 && child.pid!==process.pid)
  return child.pid
}

async function worker() {
  requireReview(process.env.NODE_ENV==='test' && process.argv[2]===mode)
  const {reviewBatchHold}=await import('./smart-reservation')
  const {batchReviewer}=await import('./smart-reservation-resolution')
  const {evidence,approval}=JSON.parse(readFileSync(0,'utf8'))
  reviewBatchHold(process.argv[3]).confirm(batchReviewer,evidence,approval,()=>process.exit(stoppedAfterSpend))
  throw Error('Missed reservation interruption.')
}

if(require.main===module) void worker().catch(()=>{
  console.error('Fictional reservation worker stopped outside the expected step.')
  process.exitCode=1
})
