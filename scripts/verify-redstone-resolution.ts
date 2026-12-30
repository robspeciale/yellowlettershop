// Offline, fictional exercise. Staff confirmation never receives a posting callback.
import { strict as assert } from 'node:assert'
import { ReviewConflict } from '@/lib/reconciliation/journal'
import { beforeLateCredit, snapshot } from '../tests/reconciliation/redstone-backup'
import { checkpointPath, reviewRedstoneHold, staffPath, type exerciseRedstone } from '../tests/reconciliation/redstone-credit'
import { redstoneReviewer } from '../tests/reconciliation/redstone-credit-resolution'
import { runApp } from './rollover-app'

async function main() {
  assert.equal(process.env.NODE_ENV,'test')
  const {root,register,original,restoreBoth}=beforeLateCredit()
  const processes=new Set<number>()
  async function launch(stage:Parameters<typeof exerciseRedstone>[1]) {
    const {pid,result}=await runApp(root,stage)
    assert(!processes.has(pid))
    processes.add(pid)
    console.log(stage,'PID',pid)
    return result
  }
  const events=await launch('redstone-deliver')
  assert(Array.isArray(events) && events.length===1)
  const [posted]=events as ReturnType<typeof exerciseRedstone>
  assert.equal(posted.action,'recorded')
  assert.deepEqual(posted.balance.charges,original.charges)
  assert.deepEqual([posted.balance.lateCount,posted.balance.lateCents,posted.balance.costCents,
    posted.balance.postageCents,posted.balance.contributionCents],[1,608,50676,41082,8824])
  const records=()=>[snapshot(root),snapshot(register)]
  const originalRecords=records()
  const restored=restoreBoth()
  const hold={code:'REDSTONE_CREDIT_REVIEW_REQUIRED'}
  assert.deepEqual(await launch('redstone-read'),hold)
  restored()
  restored.returnEvidence()
  const review=reviewRedstoneHold(root)
  const evidence=review.evidence(redstoneReviewer)
  const approval=review.issue(redstoneReviewer,evidence)
  assert.deepEqual(await launch('redstone-deliver'),hold)
  assert.throws(()=>review.confirm(redstoneReviewer,{...evidence,postingCount:2},approval),ReviewConflict)
  assert.throws(()=>review.confirm({role:'admin'},evidence,approval),ReviewConflict)
  assert.equal(review.confirm(redstoneReviewer,evidence,approval),'confirmed-existing')
  const audit=()=>[snapshot(checkpointPath(root)),snapshot(staffPath(root))]
  const confirmed=audit()
  const result=await launch('redstone-replay')
  assert.deepEqual(result,['read','replay','replay','replay'].map(action=>({action,balance:posted.balance})))
  assert.throws(()=>reviewRedstoneHold(root).confirm(redstoneReviewer,evidence,approval),ReviewConflict)
  assert.deepEqual(await launch('redstone-deliver'),[{action:'replay',balance:posted.balance}])
  assert.deepEqual(records(),originalRecords)
  assert.deepEqual(audit(),confirmed)
  assert.equal(processes.size,5)
  console.log('One original credit confirmed. No new posting. Unchanged supplier records and customer charges.')
}

main().catch(error=>{console.error(error);process.exitCode=1})
