// Starts three isolated loopback-only Next.js processes, never the regular YLS server.
import { strict as assert } from 'node:assert'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { runApp } from './rollover-app'
import { redstoneRoot, type exerciseRedstone } from '../tests/reconciliation/redstone-credit'

type Stage=Parameters<typeof exerciseRedstone>[1]

async function main() {
  assert.equal(process.env.NODE_ENV,'test')
  const root=redstoneRoot()
  const pids=new Set<number>()
  const files=()=>readdirSync(root).sort().map(name=>[name,readFileSync(join(root,name))])
  async function launch(stage:Stage) {
    const {pid,result}=await runApp(root,stage)
    assert(!pids.has(pid))
    pids.add(pid)
    assert(Array.isArray(result))
    const entries=result as ReturnType<typeof exerciseRedstone>
    console.log(stage,'PID',pid,entries.map(e=>[e.action,e.balance.costCents,e.balance.lateCount]))
    return entries
  }
  const close=await launch('redstone-close')
  assert.deepEqual(close.map(e=>e.action),['read','recorded'])
  const before=close[0].balance
  const after=close[1].balance
  assert.deepEqual([before.originalCents,before.costCents,before.lateCount,before.contributionCents],[51284,51284,0,8216])
  assert.deepEqual([after.originalCents,after.costCents,after.lateCount,after.lateCents,after.contributionCents],
    [51284,50676,1,608,8824])
  for (const summary of [before,after]) {
    assert.deepEqual(summary.charges.map(c=>c.agreedCents),[12500,20000,27000])
    assert.deepEqual([summary.revenueCents,summary.originalCreditCents,summary.postageCents],[59500,127,41082])
  }
  assert.deepEqual(after.charges,before.charges)
  assert.deepEqual(after.rows.slice(0,2),before.rows.slice(0,2))
  assert.deepEqual(after.rows[2],{...before.rows[2],costCents:27816,lateCreditCents:608,contributionCents:-816})
  const saved=files()
  assert.equal(saved.length,4)
  const replay=await launch('redstone-replay')
  assert.deepEqual(replay.map(e=>e.action),['read','replay','replay','replay'])
  for (const event of replay) assert.deepEqual(event.balance,after)
  assert.deepEqual(files(),saved)
  const last=await launch('redstone-read')
  assert.deepEqual(last,[{action:'read',balance:after}])
  assert.deepEqual(files(),saved)
  assert.equal(pids.size,3)
  console.log('Verified two restarts, one late credit, unchanged records, charges and postage.')
}

main().catch(error=>{console.error(error);process.exitCode=1})
