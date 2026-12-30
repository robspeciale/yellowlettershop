import { strict as assert } from 'node:assert'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { batchRoot, reservationBook, staffA, staffB } from '../tests/orders/smart-reservation'
import type { exerciseBatch } from '../tests/orders/smart-reservation-app'
import { runApp } from './rollover-app'

type Report=Awaited<ReturnType<typeof exerciseBatch>>

async function main() {
  const root=batchRoot()
  const dir=join(root,'reservations')
  const files=()=>readdirSync(dir).sort().map(name=>[name,readFileSync(join(dir,name))])
  const expected=['SIM-1200','SIM-140','SIM-80']
  async function race(stage:'batch-a'|'batch-b') {
    const {pid,result}=await runApp(root,stage)
    const report=result as Report
    assert(report.actor && report.selection && report.status)
    assert.deepEqual(report.available,expected)
    console.log(stage,'PID',pid,report.actor,report.status)
    return {pid,...report}
  }
  const [a,b]=await Promise.all([race('batch-a'),race('batch-b')])
  assert.notEqual(a.pid,b.pid)
  assert.deepEqual([a.actor,b.actor],[staffA.id,staffB.id])
  assert.deepEqual(a.selection,b.selection)
  assert.deepEqual([a.status,b.status].sort(),['conflict','reserved'])
  const winner=a.status==='reserved'?a:b
  const single=[{owner:winner.actor,key:winner.selection.key,ids:expected}]
  assert.deepEqual(reservationBook(root,staffA).entries,single)
  const saved=files()
  assert.equal(saved.length,3)

  // runApp resolves only after the child has closed. The next launch has
  // a clean process and build directory, with only the test storage shared.
  const {pid,result}=await runApp(root,'batch-replay')
  assert(![a.pid,b.pid].includes(pid))
  assert.deepEqual(result,{entries:single,original:winner.selection,retries:['conflict','conflict','conflict'],
    ready:0,excluded:expected,selectable:false,liveRelease:false})
  assert.deepEqual(files(),saved)
  console.log('Restart PID',pid,'retained one reservation for 1,420 pieces. Both retries and the overlapping plan were blocked.')

  const control=reservationBook(root,staffB)
  assert.equal(control.reserve(control.view('first').selection),'reserved')
  const final=reservationBook(root,staffA).entries
  assert.equal(final.length,2)
  assert.deepEqual(final[0],single[0])
  assert.deepEqual(final[1].ids,['SIM-1','SIM-2113'])
  console.log('Original files unchanged on replay. Unrelated 2,114-piece batch accepted separately.')
}

main().catch(error=>{console.error(error);process.exitCode=1})
