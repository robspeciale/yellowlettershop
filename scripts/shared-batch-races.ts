// Exercise the database constraint beneath the independent checkpoint. Run last
// in the disposable database. Nothing written here is a staff confirmation.
import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { BatchPsql, BatchSqlError } from './shared-batch-psql'

function uuid(value:string) {
  assert.match(value,/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/)
  return "'"+value+"'"
}

function request(plan:string,actor:string) {
  const operation=randomUUID()
  const command=`jsonb_build_object('action','reserve','operationId',${uuid(operation)},
    'planId',${uuid(plan)},'reason','Fictional concurrent reservation')`
  return {plan,actor,operation,command,sql:`select yls_batch.apply(${uuid(actor)},${command})`}
}

function isConflict(error:unknown) {
  return error instanceof BatchSqlError && error.code==='YB409'
}

// Count actual waiting backends. Starting two promises alone does not prove
// that both requests reached the database before the first one committed.
async function race(gate:BatchPsql,workers:BatchPsql[],pids:number[],plans:string[],actors:string[]) {
  const requests=plans.map((plan,i)=>request(plan,actors[i]))
  const locked=await gate.query(`begin;
    select count(*) from (
      select o.id from public.orders o where o.id in (
        select item from yls_batch.batch_plans p cross join lateral yls_batch.members(p.runs)
        where p.id in (${plans.map(uuid).join(',')})
      ) order by o.id for update
    ) pinned`)
  if (locked!=='3') {
    await gate.query('rollback')
    throw Error('Expected three fictional orders')
  }
  const results=Promise.allSettled(requests.map((req,i)=>workers[i].query(req.sql)))
  try {
    await gate.query(`do $wait$
      declare deadline timestamptz := clock_timestamp()+interval '5 seconds';
      begin
        loop
          exit when (select count(distinct pid)=2 and bool_or(pg_backend_pid()=any(pg_blocking_pids(pid)))
            from pg_catalog.pg_locks where pid in (${pids.join(',')}) and not granted
              and locktype in ('tuple','transactionid'));
          if clock_timestamp()>=deadline then
            raise exception using errcode='YB408',message='Both workers must contend';
          end if;
          perform pg_sleep(0.002);
        end loop;
      end $wait$;`)
  } finally {
    await gate.query('rollback')
  }
  const outcomes=await results
  const winner=outcomes.findIndex(r=>r.status==='fulfilled')
  assert.notEqual(winner,-1,'Both competing workers failed')
  const success=outcomes[winner]
  const rejected=outcomes[1-winner]
  assert(success.status==='fulfilled')
  assert(rejected.status==='rejected' && isConflict(rejected.reason),'Expected one YB409 conflict')
  const accepted=requests[winner]
  const receipt=JSON.parse(success.value)
  assert.equal(receipt.planId,accepted.plan)
  assert.equal(receipt.owner,accepted.actor)
  assert.equal(receipt.state,'reserved')
  assert.equal(receipt.version,1)
  const id=uuid(receipt.reservationId)
  const checks=await gate.query(`with selected as (
      select m.* from yls_batch.batch_plans p cross join lateral yls_batch.members(p.runs) m
      where p.id=${uuid(accepted.plan)}
    ), candidates as (
      select distinct item from yls_batch.batch_plans p cross join lateral yls_batch.members(p.runs)
      where p.id in (${plans.map(uuid).join(',')})
    )
    select
      (select count(*)=1 from yls_batch.batch_reservations where plan_id in (${plans.map(uuid).join(',')}))
      and (select count(*)=1 and bool_and(operation_id=${uuid(accepted.operation)} and reservation_id=${id})
        from yls_batch.batch_events where operation_id in (${requests.map(req=>uuid(req.operation)).join(',')}))
      and (select count(*)=(select count(*) from selected) from yls_batch.order_assignments
        where reservation_id=${id})
      and (select count(*)=3 and bool_and(case when s.item is null then a.reservation_id is null and a.run_no is null
        else a.reservation_id is not distinct from ${id} and a.run_no is not distinct from s.run end)
        from candidates c join yls_batch.order_assignments a on a.order_id=c.item
        left join selected s on s.item=c.item)`)
  assert.equal(checks,'t','Partial, missing or duplicate assignment')
  return {accepted,id,receipt,other:requests[1-winner]}
}

export async function verifyRaces(container:string,fullPlan:string,partialPlan:string,actorA:string,actorB:string) {
  assert.equal(process.env.NODE_ENV,'test')
  assert.notEqual(fullPlan,partialPlan)
  assert.notEqual(actorA,actorB)
  const source=[fullPlan,partialPlan]
  const gate=new BatchPsql(container)
  const workers=[new BatchPsql(container),new BatchPsql(container)]
  const settings=`set lock_timeout='12s'; set statement_timeout='20s';
    set idle_in_transaction_session_timeout='30s'; select pg_backend_pid()`
  try {
    const pids=await Promise.all([...workers,gate].map(async db=>Number(await db.query(settings))))
    assert(pids.every(pid=>Number.isSafeInteger(pid)&&pid>0) && new Set(pids).size===3)
    const baseline=await gate.query(`select count(distinct m.item)=3
        and count(*) filter (where p.id=${uuid(fullPlan)})=3
        and count(*) filter (where p.id=${uuid(partialPlan)})=2
        and bool_and(yls_batch.current_plan(p,null))
      from yls_batch.batch_plans p cross join lateral yls_batch.members(p.runs) m
      where p.id in (${source.map(uuid).join(',')})`)
    assert.equal(baseline,'t','Require two current fictional plans')
    let plans=source
    for(let i=0;i<100;i++){
      const pair=i%2===0?[plans[0],plans[0]]:i%4===1?plans:[plans[1],plans[0]]
      const {accepted,id,receipt,other}=await race(gate,workers,pids.slice(0,2),pair,[actorA,actorB])
      if(i===99){
        // Recover the original reply from a fresh connection without changing ownership.
        await Promise.all(workers.map(db=>db.close()))
        const fresh=new BatchPsql(container)
        try {
          assert.deepEqual(JSON.parse(await fresh.query(accepted.sql)),receipt)
          await assert.rejects(fresh.query(`select yls_batch.apply(${uuid(other.actor)},${accepted.command},true)`),isConflict)
          await assert.rejects(fresh.query(`select yls_batch.apply(${uuid(accepted.actor)},
            ${accepted.command} || '{"reason":"Changed request"}'::jsonb,true)`),isConflict)
          await assert.rejects(fresh.query(other.sql),isConflict)
        } finally { await fresh.close() }
      }
      const next=[randomUUID(),randomUUID()]
      const dissolved=await gate.query(`select yls_batch.apply(${uuid(accepted.actor)},jsonb_build_object(
        'action','dissolve','operationId',gen_random_uuid(),'reservationId',${id},
        'version',1,'reason','Reset fictional race')) ->> 'state';
        insert into yls_batch.batch_plans(id,snapshot,choice,runs,versions,contribution_cents,label)
          select case when id=${uuid(fullPlan)} then ${uuid(next[0])}::uuid else ${uuid(next[1])}::uuid end,
            snapshot,choice,runs,yls_batch.versions(yls_batch.scope(versions)),contribution_cents,label
          from yls_batch.batch_plans where id in (${source.map(uuid).join(',')});`)
      assert.equal(dissolved,'dissolved')
      plans=next
    }
    console.log('PASS 100 contended SQL races (50 identical, 50 overlapping), exact ownership, conflict and reconnect checks')
  } finally {
    await Promise.all([gate,...workers].map(db=>db.close()))
  }
}
