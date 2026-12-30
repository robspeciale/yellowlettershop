// Run only through verify-shared-batches.ps1. Each worker connects over a
// private socket to the marked test container. Never use application credentials.
import {strict as assert} from 'node:assert'
import {spawnSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {readFileSync,renameSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {SharedBatchService,sqlJson} from '@/lib/orders/shared-batch-service'
import {firstReviewer,secondReviewer,WitnessHold} from '@/lib/orders/shared-batch-witness'
import {BatchPsql,BatchSqlError} from './shared-batch-psql'
import {setup,reopen} from './shared-batch-setup'
import {verifyRaces} from './shared-batch-races'

type Test=Awaited<ReturnType<typeof setup>>
const errorCode=(code:string)=>(e:unknown)=>e instanceof BatchSqlError && e.code===code
const refused=errorCode('YB409')
const denied=errorCode('42501')
const reserve=(planId:string)=>({action:'reserve',planId,operationId:randomUUID(),reason:'Fictional plan review'})
const change=(action:string,reservationId:string,version:number)=>({
  action,reservationId,version,operationId:randomUUID(),reason:'Fictional staff decision',
})
const single=(item:string)=>`insert into public.order_dispatches(order_id,vendor_id,status,created_by)
  select '${item}',id,'sending',gen_random_uuid() from public.vendors limit 1`

async function readiness({service,db,fixtures,witness}:Test) {
  const {a,b,outsider,plans,orders}=fixtures
  const item=orders.find(row=>row.label==='SIM-1500')!.id
  const cmd=reserve(plans[2].id)
  const customer=new SharedBatchService(db,witness,outsider)
  await assert.rejects(db.query('select 1/0'),errorCode('22012'))
  assert.equal(await db.query('select 1'),'1')
  // A middle-statement failure must roll the whole batch back exactly once.
  await db.query('create temp table probe (n int);')
  await assert.rejects(db.query('insert into probe values(1);select 1/0;insert into probe values(2);'),errorCode('22012'))
  assert.equal(await db.query('select count(*) from probe'),'0')
  for(const role of ['anon','authenticated','service_role']) {
    await assert.rejects(db.query('begin; set local role '+role+'; select * from yls_batch.batch_events'),denied)
    await assert.rejects(db.query(`begin; set local role ${role}; select yls_batch.apply('${a}',${sqlJson(cmd)})`),denied)
  }
  assert.equal((await service.read()).plans.length,4)
  await assert.rejects(customer.read(),denied)
  await assert.rejects(customer.act(cmd),denied)
  await assert.rejects(service.act({...cmd,actor:b}))
  await assert.rejects(service.act({...cmd,orders:[item]}))
  await assert.rejects(service.act(cmd,true),errorCode('YB404'))
  await assert.rejects(db.query(`begin isolation level repeatable read; select yls_batch.apply('${a}',${sqlJson(cmd)})`),refused)
  await assert.rejects(db.query(`begin isolation level repeatable read; ${single(item)}`),refused)
  await assert.rejects(db.query(single(item)),refused)
  const other=randomUUID()
  await assert.rejects(db.query(`begin; insert into public.orders(id,created_by) values('${other}','${outsider}');
    ${single(other)};
    insert into yls_batch.order_assignments(order_id,owner_id,label,production_key,final_count,evidence,validated_at)
      values('${other}','${outsider}','SIM-SINGLE','blocked',10,'{}',now())`),refused)
  const waiting=orders.slice(0,3).find(row=>!plans[1].runs[0].orders.includes(row.id))!
  await db.query(`begin;update public.orders set proof_approved_by=null where id='${waiting.id}'`)
  assert(!(await service.read()).plans.some(p=>p.id===plans[1].id))
  await assert.rejects(service.act(reserve(plans[1].id)),refused)
  // Bind a fully consistent test snapshot at the deadline. This checks
  // eligibility itself, independently of the stale-plan comparison.
  for(const seconds of [0,1]) {
    const eligible=await db.query(`begin;
      update public.orders set proof_approved_at=now()-interval '4 minutes',
        metadata=metadata||jsonb_build_object('capture_before',
          now()-interval '4 minutes'+interval '4 hours'+interval '${seconds} seconds') where id='${item}';
      update public.checkout_attempts set capture_before=(o.metadata->>'capture_before')::timestamptz
        from public.orders o where o.id='${item}' and order_id=o.id;
      update yls_batch.order_assignments set production_key=yls_batch.production_key(o)
        from public.orders o where o.id='${item}' and order_id=o.id;
      select yls_batch.eligible('${item}'); rollback;`)
    assert.equal(eligible,seconds===0?'f':'t')
  }
  const cases=[
    ...["proof_urls='[]'","proof_approved_by=null","amount_refunded=1","record_count=1499",
      "amount_captured=1","vendor_assignments='{}'","expected_delivery_date=current_date",
      "metadata=metadata||'{\"charge_id\":\"changed\"}'","payment_status='pending'","mail_class='other'"]
      .map(s=>`update public.orders set ${s} where id='${item}'`),
    ...["decision='release'","capture_before=now()+interval '1 hour'","charge_id='changed'","draft_id=gen_random_uuid()"]
      .map(s=>`update public.checkout_attempts set ${s} where order_id='${item}'`),
    ...["release_by=now()","commitment='uncertain'","validated_at=now()-interval '1 day'",
      "evidence=evidence-'qualified'","evidence=evidence-'mapping'","evidence=evidence-'exclusionsClear'"]
      .map(s=>`update yls_batch.order_assignments set ${s} where order_id='${item}'`),
    `insert into public.refund_operations(id,order_id,intent_id,actor_id,amount_cents)
      values(gen_random_uuid(),'${item}','pi_'||'${item}','${a}',1)`,
  ]
  for(const change of cases) {
    await db.query('begin; '+change)
    assert(!(await service.read()).plans.some(p=>p.id===cmd.planId))
    // A rejected PostgreSQL statement rolls the test mutation back too.
    await assert.rejects(service.act(cmd),refused)
    assert.equal(await db.query('select count(*) from yls_batch.batch_events'),'0')
  }
  console.log('PASS API denials, atomic rollback, route guards, read-only miss, changed waiting order and',cases.length,'stale or invalid inputs')
}

// Simulate restoring only these synthetic database tables, never a project restore.
const tables=['batch_reservations','batch_runs','order_assignments','batch_events']
export const snapshot=(name:'before'|'saved')=>tables.map(t=>`create temp table ${name}_${t} as table yls_batch.${t};`).join('\n')
export const restore=(name:'before'|'saved')=>'truncate '+tables.map(t=>'yls_batch.'+t).join(',')+';'+
  tables.map(t=>`insert into yls_batch.${t} overriding system value select * from ${name}_${t};`).join('\n')

async function recover(container:string,{service,db,fixtures,root,witness}:Test) {
  const {a,b,plans}=fixtures
  const cmd=reserve(plans[2].id)
  await db.query(snapshot('before'))
  // The child exits without sending an application response. A fresh worker
  // must fetch the exact original receipt and may not run the selection again.
  const child=spawnSync(process.execPath,['-r',resolve('tests/setup/register.js'),__filename,container,'lost'],{
    windowsHide:true,input:JSON.stringify({a,root,cmd}),timeout:45000,stdio:['pipe','ignore','inherit'],
  })
  assert.equal(child.status,86,'Expected a stopped worker after durable confirmation')
  const fresh=new BatchPsql(container)
  try {
    const restarted=new SharedBatchService(fresh,reopen(root),a)
    const original=await restarted.act(cmd,true)
    assert.equal(original.runs.length,2)
    assert.equal(original.orders.length,4)
    assert.deepEqual(await service.act(cmd),original)
    await assert.rejects(service.act({...cmd,reason:'Changed decision'}),refused)
    await assert.rejects(new SharedBatchService(fresh,reopen(root),b).act(cmd,true),refused)
    await assert.rejects(service.act(reserve(cmd.planId)),refused)
    assert.equal((await service.read()).events.length,1)
    await db.query(snapshot('saved'))
    await db.query(restore('before'))
    assert.equal((await restarted.read()).held,true)
    await assert.rejects(restarted.act(reserve(cmd.planId)),WitnessHold)
    const accepted=join(root,'accepted','0000000000.event')
    renameSync(accepted,join(root,'preserved'))
    await assert.rejects(service.act(cmd,true),WitnessHold)
    await db.query(restore('saved'))
    assert.throws(()=>witness.observe([],firstReviewer),WitnessHold)
    renameSync(join(root,'preserved'),accepted)
    const history=await service.history()
    assert.throws(()=>witness.observe(history,'admin'),WitnessHold)
    const proof=witness.observe(history,firstReviewer)
    const ticket=witness.approve(history,firstReviewer,proof)
    assert.throws(()=>witness.resolve(history,firstReviewer,{},ticket),WitnessHold)
    witness.interrupt(history,firstReviewer,proof,ticket)
    await assert.rejects(service.act(cmd,true),WitnessHold)
    assert.throws(()=>witness.resolve(history,firstReviewer,proof,ticket),WitnessHold)
    assert.throws(()=>witness.approve(history,secondReviewer,proof),WitnessHold)
    const next=witness.observe(history,secondReviewer)
    const approval=witness.approve(history,secondReviewer,next)
    witness.resolve(history,secondReviewer,next,approval)
    assert.throws(()=>witness.resolve(history,secondReviewer,next,approval),WitnessHold)
    await service.recordReviews()
    await service.recordReviews()
    assert.equal(await db.query('select count(*) from yls_batch.batch_recovery_reviews'),'5')
    assert.deepEqual(await restarted.act(cmd,true),original)
    const state=await service.read()
    assert.equal(state.held,false)
    assert.equal(state.events.length,6)
    assert(!JSON.stringify(state).includes(approval.id))
    assert(!JSON.stringify(state).includes(fixtures.orders[0].buyer))
    const rid=original.reservationId
    await assert.rejects(db.query(`update yls_batch.batch_events set actor='${b}'`),refused)
    await assert.rejects(db.query(single(original.orders[0])),refused)
    // Any change to frozen evidence requires review, even an extra field.
    await db.query(`begin;update yls_batch.order_assignments set evidence=evidence||'{"amended":true}'
      where order_id='${original.orders[0]}'`)
    assert.equal((await service.read()).reservations[0].state,'held')
    await db.query('rollback')
    const transfer=change('transfer',rid,1)
    assert.equal((await service.act(transfer)).owner,b)
    assert.equal((await restarted.read()).reservations[0].mine,false)
    await assert.rejects(service.act(change('dissolve',rid,1)),refused)
    for(const mutation of ["commitment='uncertain'","commitment='committed'","release_by=now()"]) {
      await db.query(`begin; update yls_batch.order_assignments set ${mutation} where order_id='${original.orders[0]}'`)
      const row=(await service.read()).reservations[0]
      assert.equal(row.state,'held')
      assert.equal(row.overdue,mutation==='release_by=now()')
      await assert.rejects(service.act(change('dissolve',rid,2)),refused)
    }
    const dissolution=change('dissolve',rid,2)
    assert.equal((await service.act(dissolution)).state,'dissolved')
    await assert.rejects(service.act(reserve(cmd.planId)),refused)
    await assert.rejects(db.query(single(original.orders[0])),refused)
    const renewed=(await service.read()).plans.find(plan=>plan.runs.length===2)
    assert(renewed && renewed.id!==cmd.planId)
    assert.deepEqual(await service.act(cmd,true),original)
    assert.equal((await service.read()).reservations[0].state,'dissolved')
    console.log('PASS restart, two-run recovery, restore, second reviewer, safe handoff, deadlines and dissolution')
  } finally {await fresh.close()}
}

async function serviceRace(container:string,{db,service,fixtures,root,witness}:Test) {
  const {a,b,plans}=fixtures
  const other=new BatchPsql(container)
  try {
    const staff=new SharedBatchService(other,reopen(root),b)
    const results=await Promise.allSettled([service.act(reserve(plans[3].id)),staff.act(reserve(plans[3].id))])
    assert.equal(results.filter(x=>x.status==='fulfilled').length,1)
    const state=await staff.read()
    assert.equal(state.reservations.filter(r=>r.state==='reserved').length,1)
    assert(!state.held)
    await db.query(`update yls_batch.staff set enabled=false where actor='${a}'`)
    await assert.rejects(service.read(),denied)
    await assert.rejects(service.act(reserve(plans[0].id)),denied)
    await db.query(`update yls_batch.staff set enabled=true where actor='${a}'`)
    await db.query(`begin;update yls_batch.order_assignments set reservation_id=null,run_no=null where label='SIM-1'`)
    assert.equal((await service.read()).held,true)
    await db.query('rollback')
    const history=await service.history()
    assert.throws(()=>witness.verify(history),WitnessHold)
    const proof=witness.observe(history,firstReviewer)
    witness.resolve(history,firstReviewer,proof,witness.approve(history,firstReviewer,proof))
    assert.equal((await service.read()).held,false)
    assert.equal(await db.query('select count(*) from public.order_dispatches'),'0')
    console.log('PASS two service clients, revocation, partial restore detection and no dispatch')
  } finally {await other.close()}
}

async function main(container:string) {
  assert.equal(process.env.NODE_ENV,'test')
  if(process.argv[3]==='lost') {
    const {root,a,cmd}=JSON.parse(readFileSync(0,'utf8'))
    const db=new BatchPsql(container)
    try {await new SharedBatchService(db,reopen(root),a).act(cmd)}
    finally {await db.close()}
    process.exit(86)
  }
  const test=await setup(container)
  try {
    const {a,b,plans}=test.fixtures
    await readiness(test)
    await recover(container,test)
    await serviceRace(container,test)
    // The final low-level tests bypass the service deliberately to prove
    // that the database itself rejects duplicates without the file lock.
    await verifyRaces(container,plans[0].id,plans[1].id,a,b)
  } finally {await test.close()}
}

if(require.main===module) main(process.argv[2]).catch(error=>{
  console.error(error)
  process.exitCode=1
})
