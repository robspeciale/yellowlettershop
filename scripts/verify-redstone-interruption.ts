// Only the isolated YLS app, disposable staff worker and fictional records.
import { strict as assert } from 'node:assert'
import { fingerprint, ReviewConflict } from '@/lib/reconciliation/journal'
import { read } from '../tests/reconciliation/credit-resolution'
import { beforeLateCredit, snapshot } from '../tests/reconciliation/redstone-backup'
import { checkpointPath, reviewRedstoneHold, staffPath, type exerciseRedstone } from '../tests/reconciliation/redstone-credit'
import { redstoneReviewer as first } from '../tests/reconciliation/redstone-credit-resolution'
import { secondRedstoneReviewer as second } from '../tests/reconciliation/redstone-credit-recovery'
import { runApp } from './rollover-app'

async function main() {
  assert.equal(process.env.NODE_ENV,'test')
  const {root,register,original,restoreBoth}=beforeLateCredit()
  const staff=staffPath(root)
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
  const {balance}=posted
  assert.equal(posted.action,'recorded')
  assert.deepEqual(balance.charges,original.charges)
  assert.deepEqual([balance.lateCount,balance.lateCents,balance.costCents,balance.postageCents,
    balance.contributionCents],[1,608,50676,41082,8824])
  const records=()=>[snapshot(root),snapshot(register)]
  const originalRecords=records()
  const hold={code:'REDSTONE_CREDIT_REVIEW_REQUIRED'}
  const restored=restoreBoth()
  assert.deepEqual(await launch('redstone-read'),hold)
  restored()
  restored.returnEvidence()

  const review=reviewRedstoneHold(root)
  assert.equal(review.recovery.interrupt(),'interrupted')
  const spent=read(staff,'spent')
  const prior=read(staff,'issued') as {approval:unknown;evidence:unknown}
  console.log('Observed the first worker exit after spending approval and before confirmation.')
  assert.deepEqual(await launch('redstone-deliver'),hold)
  const {recovery}=reviewRedstoneHold(root)
  assert.throws(()=>review.confirm(first,prior.evidence,prior.approval),ReviewConflict)
  assert.throws(()=>recovery.evidence(first),ReviewConflict)
  assert.throws(()=>recovery.issue(second,prior.evidence),ReviewConflict)
  const fresh=recovery.evidence(second)
  const ticket=recovery.issue(second,fresh)
  assert.throws(()=>recovery.confirm(second,fresh,prior.approval),ReviewConflict)
  assert.throws(()=>recovery.confirm(first,fresh,ticket),ReviewConflict)
  assert.deepEqual(await launch('redstone-invoice'),hold)
  assert.deepEqual(records(),originalRecords)
  assert.equal(reviewRedstoneHold(root).recovery.confirm(second,fresh,ticket),'confirmed-existing')
  const audit=()=>[checkpointPath(root),staff,staff+'.second'].map(dir=>
    snapshot(dir).map(([name,data])=>[name,fingerprint(data.toString())]))
  const saved=audit()
  assert.deepEqual(await launch('redstone-replay'),['read','replay','replay','replay'].map(action=>({action,balance})))
  const after=reviewRedstoneHold(root)
  assert.throws(()=>after.confirm(first,prior.evidence,prior.approval),ReviewConflict)
  assert.throws(()=>after.recovery.confirm(second,fresh,ticket),ReviewConflict)
  assert.deepEqual(await launch('redstone-deliver'),[{action:'replay',balance}])
  assert.deepEqual(records(),originalRecords)
  assert.deepEqual(read(staff,'spent'),spent)
  assert.deepEqual(audit(),saved)
  assert.equal(processes.size,6)
  console.log('Independent review confirmed the existing credit. Both approvals spent. No duplicate or charge change.')
}

main().catch(error=>{console.error(error);process.exitCode=1})
