// Local-only: each phase uses a new Next.js process. No provider or production adapter.
import { strict as assert } from 'node:assert'
import { runApp } from './rollover-app'
import { beforeLateCredit } from '../tests/reconciliation/redstone-backup'
import type { exerciseRedstone } from '../tests/reconciliation/redstone-credit'

async function main() {
  assert.equal(process.env.NODE_ENV,'test')
  const {root,original,restore}=beforeLateCredit()
  const processes=new Set<number>()
  async function launch(stage:Parameters<typeof exerciseRedstone>[1]) {
    const {pid,result}=await runApp(root,stage)
    assert(!processes.has(pid))
    processes.add(pid)
    assert(Array.isArray(result))
    const events=result as ReturnType<typeof exerciseRedstone>
    console.log(stage,'PID',pid,events.map(e=>[e.action,e.balance.costCents,e.balance.lateCount]))
    return events
  }
  assert.deepEqual([original.costCents,original.lateCount,original.originalCreditCents],[51284,0,127])
  const posted=await launch('redstone-deliver')
  assert.deepEqual(posted.map(e=>e.action),['recorded'])
  const accepted=posted[0].balance
  assert.deepEqual([accepted.originalCents,accepted.originalCreditCents,accepted.postageCents,
    accepted.costCents,accepted.lateCents,accepted.lateCount,accepted.contributionCents],
    [51284,127,41082,50676,608,1,8824])
  assert.deepEqual(accepted.charges,original.charges)
  assert.deepEqual(accepted.charges.map(c=>c.agreedCents),[12500,20000,27000])
  assert.deepEqual(accepted.rows.slice(0,2),original.rows.slice(0,2))
  assert.equal(accepted.rows[2].costCents,27816)
  const unchanged=restore()
  console.log('Verified original-only application backup. No local late credit or claim remains.')
  // Read before any incoming memo. Then retry the normal delivery, followed by the invoice and two more copies.
  for (const stage of ['redstone-read','redstone-deliver','redstone-replay'] as const) {
    const events=await launch(stage)
    const actions=stage==='redstone-read'?['read']:stage==='redstone-deliver'?['replay']:['read','replay','replay','replay']
    assert.deepEqual(events.map(e=>e.action),actions)
    for (const event of events) assert.deepEqual(event.balance,accepted)
    unchanged()
  }
  assert.equal(processes.size,4)
  console.log('One independent acceptance, zero new postings, original customer charges and all restored bytes unchanged.')
}

main().catch(error=>{console.error(error);process.exitCode=1})
