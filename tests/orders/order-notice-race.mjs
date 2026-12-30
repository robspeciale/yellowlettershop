// Run with node -r ./tests/setup/register.js tests/orders/order-notice-race.mjs
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { setTimeout as delay } from 'node:timers/promises'
import { withDisposablePostgres } from './disposable-postgres.mjs'

const require = createRequire(import.meta.url)
require('tsconfig-paths').register({
  baseUrl:process.cwd(), paths:{'@/*':['./*'],'server-only':['node_modules/next/dist/compiled/server-only/empty.js']},
})
const { fixture, owner, intent, email } = require('./order-notice-faults')
const { stub } = require('../lib/admin/history-example')
const quote = value => "'" + String(value).replaceAll("'", "''") + "'"

function schema() {
  const sql=file=>readFileSync(new URL('../../supabase/migrations/'+file+'.sql',import.meta.url),'utf8').replaceAll('\r\n','\n')
  const model=sql('20260613000000_consolidate_db1_model')
  function one(pattern) {
    const matches=model.match(pattern)
    assert.equal(matches?.length,1)
    return matches[0]
  }
  return [
    one(/^do .*create type public\.order_status as enum .*$/gm),
    one(/^create table if not exists public\.orders \(\n[^;]+\n\);/gm),
    one(/^do .*alter table public\.orders add constraint orders_pkey .*$/gm),
    sql('20260801000000_orders_refund_columns'),
    'create table simulated_transport (order_id uuid not null);',
  ].join('\n')
}

// Translate the application's equality and null predicates to native PostgreSQL.
// Independent psql sessions do the reads, conflicting updates and commit.
function orders(sql,worker,interrupt) {
  const clauses=[]
  let patch
  function field(key) {
    const [column,attr,extra]=key.split('->>')
    assert.match(column,/^[a-z_]+$/)
    assert.equal(extra,undefined)
    if(!attr)return column
    assert.equal(column,'metadata')
    assert.match(attr,/^[a-z_]+$/)
    return 'metadata->>'+quote(attr)
  }
  return {
    select(){return this},
    update(obj){assert.deepEqual(Object.keys(obj),['metadata']);patch=obj.metadata;return this},
    eq(key,value){assert.ok(value!=null);clauses.push(field(key)+'='+quote(value));return this},
    is(key,value){assert.equal(value,null);clauses.push(field(key)+' is null');return this},
    async maybeSingle() {
      assert.ok(clauses.some(s=>s.startsWith('id='))&&clauses.some(s=>s.startsWith('created_by=')))
      const where=' where '+clauses.join(' and ')
      if(!patch) return {data:JSON.parse(await sql('select row_to_json(o) from orders o'+where,worker)||'null')}
      assert.ok(clauses.some(s=>s.startsWith("metadata->>'notice_revision'=")))
      const id=await sql('update orders set metadata='+quote(JSON.stringify(patch))+
        '::jsonb'+where+' returning id',worker)
      if(id && interrupt && patch.order_notices.confirmation.state==='sending') {
        throw Error('Fictional lost claim response')
      }
      return {data:id?{id}:null}
    },
  }
}

async function until(predicate) {
  const stop=Date.now()+12000
  while(Date.now()<stop) {
    if(await predicate())return
    await delay(50)
  }
  throw Error('Expected simultaneous workers did not reach the barrier')
}

async function exercise({sql,connect,restart}) {
  let active,external=0,sends=0
  global.fetch=async()=>{external++;throw Error('No network transport')}
  process.env.NEXT_PUBLIC_APP_URL='https://yls.example.test'
  stub('@/lib/email',{async trySendEmail(to,content) {
    sends++
    assert.equal(to,email)
    assert.ok(content.text.includes(active.id))
    await sql('insert into simulated_transport values ('+quote(active.id)+')')
    if(active.mode==='lost-acceptance')throw Error('Response lost after fictional acceptance')
    return true
  }})
  const {notifyOrder,stageNotice}=require('@/lib/orders/order-notice')
  const pending=[]
  for(const mode of ['accepted','lost-claim','lost-acceptance','quantity-edit']) {
    const f=fixture()
    const id=randomUUID()
    const plan=stageNotice(f.row.metadata,'confirmation')
    const ref={id,owner,intent,amount:12.5,count:10}
    const row={...f.row,id,metadata:plan.metadata}
    f.attempt.order_id=id
    active={id,mode}
    await sql('insert into orders select * from jsonb_populate_record(null::orders,'+
      quote(JSON.stringify(row))+'::jsonb)')
    const run=worker=>notifyOrder({...f.db,from:table=>table==='orders'?
      orders(sql,worker,mode==='lost-claim'):f.db.from(table)},plan,ref)
    const read=()=>sql("select concat_ws('/',metadata->'order_notices'->'confirmation'->>'state',"+
      'record_count,(select count(*) from simulated_transport where order_id=o.id)) '+
      'from orders o where id='+quote(id))
    const blocker=connect('row_barrier')
    const barrier=blocker.result.then(()=>true,()=>false)
    const calls=[]
    try {
      blocker.input.write('begin; select id from orders where id='+quote(id)+' for update;\n')
      await until(async()=>await sql("select count(*) from pg_stat_activity where application_name='row_barrier'"+
        " and state='idle in transaction'")==='1')
      calls.push(run('claim_a'),run('claim_b'))
      await until(async()=>await sql("select count(distinct pid) from pg_stat_activity where "+
        "application_name in ('claim_a','claim_b') and wait_event_type='Lock' and state='active'")==='2')
      if(mode==='quantity-edit')blocker.input.write('update orders set record_count=11 where id='+quote(id)+';\n')
    } finally {
      blocker.input.end('commit;\n')
      await Promise.all(calls)
      assert.ok(await barrier)
    }
    const expected={
      accepted:'accepted/10/1','lost-claim':'sending/10/0','lost-acceptance':'review/10/1','quantity-edit':'pending/11/0',
    }[mode]
    assert.equal(await read(),expected)
    pending.push({run,read,expected,id,mode})
    console.log('PASS two distinct PostgreSQL lock waiters and '+mode)
  }
  assert.equal(sends,2)
  await restart()
  for(const test of pending) {
    active=test
    assert.equal(await test.read(),test.expected)
    await Promise.all([test.run('replay_a'),test.run('replay_b')])
    assert.equal(await test.read(),test.expected)
  }
  assert.equal(sends,2)
  assert.equal(external,0)
  console.log('PASS restart and replay of all four original requests, zero repeated notices')
}

await withDisposablePostgres(schema(),exercise)
