// Invoked by verify-shared-batches.ps1 -IsolatedPair only. The host maps each
// simulated workstation to its own authenticated role and private SQL session.
import {strict as assert} from 'node:assert'
import {randomUUID} from 'node:crypto'
import {sharedAction} from '@/lib/orders/shared-batch-contract'
import {SharedBatchService} from '@/lib/orders/shared-batch-service'
import {WitnessHold,WitnessConflict} from '@/lib/orders/shared-batch-witness'
import {DrillContainers} from './shared-batch-containers'
import {IndependentCheckpoint} from './shared-batch-vault'
import {BatchPsql,BatchSqlError} from './shared-batch-psql'
import {seed} from './shared-batch-db'
import {snapshot,restore} from './verify-shared-batches'

const stations=['left','right'] as const
const denied=(e:unknown)=>e instanceof BatchSqlError && e.code==='YB409'

// Neither claim proceeds until both staff sessions have read the same old
// database history and captured the checkpoint that protects it.
function simultaneous(sessions:BatchPsql[]) {
  let release:()=>void
  const ready=new Promise<void>(ok=>{release=ok})
  const seen=new Set<number>()
  const timer=setTimeout(()=>release(),15000)
  return sessions.map((db,index)=>({
    async query(sql:string) {
      const rows=await db.query(sql)
      if(sql.startsWith('with latest') && !seen.has(index)) {
        seen.add(index)
        if(seen.size===sessions.length) {
          clearTimeout(timer)
          release()
        }
        await ready
        assert.equal(seen.size,2)
      }
      return rows
    },
  }))
}

async function rehearse(database:string) {
  assert.equal(process.env.NODE_ENV,'test')
  const db=new BatchPsql(database)
  const sessions=stations.map(()=>new BatchPsql(database))
  const units=new DrillContainers()
  try {
    const {a,b,plans}=await seed(db)
    const actors=[a,b]
    const pids=await Promise.all(sessions.map(conn=>conn.query('select pg_backend_pid()')))
    assert.notEqual(pids[0],pids[1])
    const [full,overlap]=plans
    assert.equal(full.runs[0].orders.length,3)
    assert.equal(overlap.runs[0].orders.length,2)
    assert(overlap.runs[0].orders.every(id=>full.runs[0].orders.includes(id)))
    await db.query(snapshot('before'))
    units.provision()
    const checkpoint=new IndependentCheckpoint(units)
    const firstKeeper=checkpoint.start()
    checkpoint.initialize()
    const original=stations.map(station=>units.start(station))
    assert.equal(new Set([firstKeeper,...original]).size,3)
    const competing=simultaneous(sessions).map((conn,i)=>new SharedBatchService(conn,checkpoint,actors[i]))
    const commands=await Promise.all(stations.map(async (station,i)=>{
      const command=sharedAction.parse(await units.request(station,{action:'prepare',label:station,planId:plans[i].id}))
      assert(command.action==='reserve' && command.planId===plans[i].id)
      return command
    }))
    assert.notEqual(commands[0].operationId,commands[1].operationId)
    const attempts=await Promise.allSettled(competing.map((staff,i)=>staff.act(commands[i])))
    const winner=attempts.findIndex(attempt=>attempt.status==='fulfilled')
    assert(winner>=0)
    const loser=1-winner
    const losing=attempts[loser]
    assert(losing.status==='rejected' && losing.reason instanceof WitnessConflict)
    const accepted=attempts[winner]
    assert(accepted.status==='fulfilled')
    const receipt=accepted.value
    assert.equal(receipt.owner,actors[winner])
    assert.deepEqual(receipt.runs,plans[winner].runs)
    const command=commands[winner]
    const worker=stations[winner]
    const total=()=>db.query('select count(*) from yls_batch.batch_events')
    const verifyOne=async()=>{
      assert.equal(await total(),'1')
      assert.equal(await db.query(`select count(*)=1 and bool_and(id='${receipt.reservationId}' and owner_id='${actors[winner]}')
        from yls_batch.batch_reservations`),'t')
      assert.deepEqual(JSON.parse(await db.query('select jsonb_agg(order_id order by order_id) from yls_batch.order_assignments where reservation_id is not null')),
        [...receipt.orders].sort())
    }
    await verifyOne()
    console.log('PASS distinct isolated workers, simultaneous overlapping claims, one owner, no partial assignment')

    // Simulate losing the first response before the winning worker saves it.
    const staff=sessions.map((conn,i)=>new SharedBatchService(conn,checkpoint,actors[i]))
    assert.deepEqual(await units.request(worker,{action:'status'}),{prepared:true,confirmed:false})
    const retry=await units.request(worker,{action:'retry'})
    assert.deepEqual(retry,command)
    assert.deepEqual(await staff[winner].act(retry,true),receipt)
    const confirmation={action:'confirm',operationId:command.operationId,reservationId:receipt.reservationId}
    assert.deepEqual(await units.request(worker,confirmation),{confirmed:true})
    await assert.rejects(units.request(worker,{...confirmation,reservationId:randomUUID()}),/refused/)
    await assert.rejects(staff[loser].act(retry,true),denied)
    await assert.rejects(staff[loser].act(commands[loser]),denied)
    await verifyOne()
    await db.query(snapshot('saved'))
    const head=checkpoint.position()
    console.log('PASS lost response recovered by original worker only, wrong confirmation and competing retry denied')

    // No worker disks or database connections survive this replacement.
    for(const [i,station] of stations.entries()) {
      await sessions[i].close()
      units.stop(station)
      assert(!original.includes(units.start(station)))
      assert.deepEqual(await units.request(station,{action:'status'}),{prepared:false,confirmed:false})
      await assert.rejects(units.request(station,{action:'retry'}),/refused/)
      sessions[i]=new BatchPsql(database)
      assert(!pids.includes(await sessions[i].query('select pg_backend_pid()')))
      staff[i]=new SharedBatchService(sessions[i],checkpoint,actors[i])
    }
    // Losing the checkpoint cannot authorize a different, otherwise valid plan.
    units.stop('keeper')
    const fresh=await units.request(stations[loser],{action:'prepare',label:stations[loser],planId:plans[3].id})
    await assert.rejects(staff[loser].act(fresh),/Checkpoint unavailable/)
    await verifyOne()
    assert.notEqual(checkpoint.start(),firstKeeper)
    assert.equal(checkpoint.position(),head)
    assert((await staff[loser].read()).plans.some(p=>p.id===plans[3].id))
    const next=await units.request(worker,{action:'prepare',label:worker,planId:command.planId})
    await assert.rejects(staff[winner].act(next),denied)
    // Recover from the server record, never a discarded worker's local files.
    const rows=(await staff[winner].history()).map(line=>JSON.parse(line))
    assert.equal(rows.length,1)
    assert.equal(rows[0].actor,actors[winner])
    const originalCommand=sharedAction.parse(rows[0].request)
    assert.deepEqual(originalCommand,command)
    assert.deepEqual(await staff[winner].act(originalCommand,true),receipt)
    await verifyOne()
    console.log('PASS both worker files lost, new sessions, checkpoint outage blocked writes, independent restart retained original')

    // Restore both other stores before any reader can latch a hold. The
    // untouched checkpoint is now the only current record in service.
    const beforeRollback=checkpoint.position()
    await db.query(restore('before'))
    checkpoint.olderAcceptance()
    assert.equal(await total(),'0')
    assert.equal(checkpoint.position(),beforeRollback)
    assert.equal((await staff[loser].read()).held,true)
    await assert.rejects(staff[winner].act(next),WitnessHold)
    await assert.rejects(staff[loser].act(fresh),WitnessHold)
    assert.equal(await total(),'0')
    units.stop('keeper')
    checkpoint.start()
    assert.equal((await staff[winner].read()).held,true)
    await db.query(restore('saved'))
    const restored=await staff[winner].history()
    assert.throws(()=>checkpoint.review(restored),WitnessHold)
    checkpoint.restoreAcceptance()
    assert.equal((await staff[loser].read()).held,true)
    assert(checkpoint.review(restored))
    assert.throws(()=>checkpoint.review(restored),WitnessHold)
    assert.deepEqual(await staff[winner].act(command,true),receipt)
    await assert.rejects(staff[winner].act(next),denied)
    await assert.rejects(staff[loser].act(commands[loser]),denied)
    await verifyOne()
    assert.equal(await db.query('select count(*) from public.order_dispatches'),'0')
    assert.equal(checkpoint.reviewHistory().length,3)
    console.log('PASS joint rollback held both workers through restart, incomplete and repeated review blocked, original restored once, zero dispatches')
  } finally {
    try {await Promise.all([db,...sessions].map(c=>c.close()))}
    finally {units.dispose()}
  }
}

rehearse(process.argv[2]).catch(error=>{
  console.error(error instanceof Error ? error.name+' '+error.message.split('\n')[0] : 'Pair check failed')
  if(error instanceof Error) console.error(error.stack?.split('\n').filter(row=>row.includes('scripts')).slice(0,3))
  process.exitCode=1
})
