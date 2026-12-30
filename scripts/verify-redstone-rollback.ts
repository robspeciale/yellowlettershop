// Local rehearsal. Each request starts in a fresh offline Next.js process.
import { strict as assert } from 'node:assert'
import { runApp } from './rollover-app'
import { beforeLateCredit, snapshot } from '../tests/reconciliation/redstone-backup'
import { checkpointPath, type exerciseRedstone } from '../tests/reconciliation/redstone-credit'

async function main() {
  assert.equal(process.env.NODE_ENV,'test')
  const {root,original,restoreBoth}=beforeLateCredit()
  const guard=checkpointPath(root)
  const processes=new Set<number>()
  async function launch(stage:Parameters<typeof exerciseRedstone>[1]) {
    const {pid,result}=await runApp(root,stage)
    assert(!processes.has(pid))
    processes.add(pid)
    console.log(stage,'PID',pid)
    return result
  }
  const initial=await launch('redstone-deliver')
  assert(Array.isArray(initial) && initial.length===1)
  const [event]=initial as ReturnType<typeof exerciseRedstone>
  assert.equal(event.action,'recorded')
  assert.deepEqual([original.costCents,event.balance.costCents,event.balance.lateCount,event.balance.lateCents],
    [51284,50676,1,608])
  assert.deepEqual(event.balance.charges,original.charges)
  assert.deepEqual(original.charges.map(c=>c.agreedCents),[12500,20000,27000])
  const posted=snapshot(guard)
  assert.deepEqual(posted.map(([name])=>name),['intent','posted'])
  const unchanged=restoreBoth()
  assert.deepEqual(snapshot(guard),posted)
  console.log('Both pre-credit backups restored. Independent checkpoint still posted.')
  for (const stage of ['redstone-read','redstone-deliver','redstone-invoice','redstone-deliver'] as const) {
    assert.deepEqual(await launch(stage),{code:'REDSTONE_CREDIT_REVIEW_REQUIRED'})
    assert.deepEqual(snapshot(guard),[posted[0],['review-required',posted[1][1]]])
    unchanged()
  }
  assert.equal(processes.size,5)
  console.log('Staff review required on all four restarts. Both restored stores unchanged. Zero new postings.')
}

main().catch(error=>{console.error(error);process.exitCode=1})
