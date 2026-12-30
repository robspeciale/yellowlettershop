// Opt in with node -r ./tests/setup/register.js tests/lib/admin/credit-entries-db.mjs
// Use the real ledger, unique key and audit schema. Auth is a fictional local substitute.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { setTimeout as delay } from 'node:timers/promises'
import { withDisposablePostgres } from '../../orders/disposable-postgres.mjs'

const require=createRequire(import.meta.url)
const {addUserCredit}=require('@/lib/admin/credit-entry')
const {creditHistory}=require('@/lib/admin/credit-history')
const account=randomUUID(), a=randomUUID(), b=randomUUID()
const value=x=>x==null?'null':"'"+String(typeof x==='object'?JSON.stringify(x):x).replaceAll("'","''")+"'"
const migration=name=>readFileSync(new URL('../../../supabase/migrations/'+name+'.sql',import.meta.url),'utf8')
const ddl=[
  'create schema auth; create table auth.users (id uuid primary key);',
  'create table user_profiles (user_id uuid primary key references auth.users);',
  'insert into auth.users values '+[account,a,b].map(x=>'('+value(x)+')').join(',')+';',
  'insert into user_profiles values ('+value(account)+');',
  migration('20260328000001_admin_audit_log'),
  migration('20260328000004_user_management_tables'),
].join('\n')

let conflicts=0,external=0
global.fetch=async()=>{external++;throw Error('No external traffic')}

function adapter(sql,worker,lost=false) {
  const db={auth:{admin:{getUserById:async id=>({data:{user:{id}}})}},
    from(table) {
      assert.ok(['user_profiles','user_credits','admin_audit_log'].includes(table))
      let fields,patch,owner
      const filters={}
      const sort=[]
      return {
        select(columns,options){
          if(!patch && table==='admin_audit_log') {
            assert.equal(options.count,'exact')
            assert.equal(columns,'id,actor_id,action,target_type,target_id,entry_id:new_value->>entryId,'+
              'entry_type:new_value->>type,entry_amount:new_value->amount,entry_balance:new_value->balanceAfter')
          } else assert.match(columns,/^[a-z_,]+$/)
          if(!patch && table==='user_credits')assert.equal(options.count,'exact')
          fields=columns
          return this
        },
        eq(k,v){
          if(table==='admin_audit_log')filters[k]=v
          else {assert.equal(k,'user_id');assert.equal(v,account);owner=v}
          return this
        },
        not(k,op,v){assert.deepEqual([k,op,v],['new_value->>entryId','is',null]);filters.tracked=true;return this},
        order(k,opts){assert.equal(opts.ascending,false);sort.push(k);return this},
        async limit(limit) {
          if(table==='admin_audit_log'){
            assert.equal(limit,1000)
            assert.deepEqual(filters,{action:'user_credit_added',target_id:account,target_type:'user',tracked:true})
            const rows=JSON.parse(await sql("select coalesce(json_agg(t),'[]') from (select id,actor_id,action,"+
              "target_type,target_id,new_value->>'entryId' as entry_id,new_value->>'type' as entry_type,"+
              "new_value->'amount' as entry_amount,new_value->'balanceAfter' as entry_balance from admin_audit_log "+
              "where target_type='user' and action='user_credit_added' and new_value->>'entryId' is not null "+
              'and target_id='+value(account)+') t',worker))
            return {data:rows,count:rows.length}
          }
          assert.deepEqual(sort,['created_at','id'])
          assert.equal(limit,1000)
          assert.equal(owner,account)
          const result=JSON.parse(await sql('select json_build_object('+
            "'data',coalesce(json_agg(t order by created_at desc nulls last,id desc),'[]'),"+
            "'count',(select count(*) from user_credits where user_id="+value(account)+')) from (select '+
            fields+' from user_credits where user_id='+value(account)+
            ' order by created_at desc nulls last,id desc limit 1000) t',worker))
          return result
        },
        async maybeSingle() {
          assert.equal(table,'user_profiles')
          assert.equal(owner,account)
          return {data:JSON.parse(await sql('select row_to_json(u) from user_profiles u where user_id='+
            value(owner),worker))}
        },
        insert(input){patch=input;return this},
        async single() {
          assert.ok(patch && ['user_credits','admin_audit_log'].includes(table))
          const keys=Object.keys(patch)
          for(const k of keys)assert.match(k,/^[a-z_]+$/)
          // Map a primary-key conflict to a failed insert, as the API would.
          // An unrelated SQL failure still fails the test.
          const insert='insert into '+table+' ('+keys.join(',')+') values ('+
            keys.map(k=>value(patch[k])).join(',')+') on conflict(id) do nothing returning '+fields
          const receipt=await sql('with changed as ('+insert+') select row_to_json(c) from changed c',worker)
          if(!receipt) {conflicts++;return {data:null,error:{code:'23505'}}}
          if(lost && table==='user_credits')throw Error('Fictional lost response after insert')
          return {data:JSON.parse(receipt)}
        },
      }
    },
  }
  return db
}

async function waitFor(sql,condition,count) {
  const stop=Date.now()+12000
  while(Date.now()<stop) {
    if(await sql('select count(distinct pid) from pg_stat_activity where '+condition)===String(count))return
    await delay(40)
  }
  throw Error('Concurrent database barrier was not reached')
}

await withDisposablePostgres(ddl,async({sql,connect,restart})=>{
  const first=adapter(sql,'entry_a'),second=adapter(sql,'entry_b')
  const read=()=>creditHistory(first,account)
  const input=(revision,amount)=>({type:'credit',amount,description:'Fictional entry',revision})
  const opening=await read()
  assert.equal(opening.balance,0)
  assert.ok(await addUserCredit(first,account,input(opening.revision,1),a))
  const reviewed=await read()
  const applyA=()=>addUserCredit(first,account,input(reviewed.revision,2),a)
  const applyB=()=>addUserCredit(second,account,input(reviewed.revision,3),b)
  const gate=connect('ledger_barrier')
  const held=gate.result.then(()=>true,()=>false)
  let results
  try {
    gate.input.write('begin; lock table user_credits in share mode;\n')
    await waitFor(sql,"application_name='ledger_barrier' and state='idle in transaction'",1)
    results=Promise.allSettled([applyA(),applyB()])
    await waitFor(sql,"application_name in ('entry_a','entry_b') and wait_event_type='Lock' and state='active'",2)
  } finally {
    gate.input.end('commit;\n')
    assert.ok(await held)
  }
  const attempts=await results
  assert.ok(attempts.every(x=>x.status==='fulfilled'))
  const receipts=attempts.map(x=>x.value)
  assert.equal(receipts.filter(Boolean).length,1)
  assert.equal(conflicts,1)
  const after=await read()
  assert.equal(after.total,2)
  assert.equal(after.balance,receipts[0]?3:4)
  assert.equal(await sql('select count(*) from admin_audit_log'),'2')
  console.log('PASS two reviewers, two PostgreSQL lock waiters and one entry from the reviewed balance')
  await restart()
  assert.deepEqual(await Promise.all([applyA(),applyB()]),[null,null])
  assert.deepEqual(await read(),after)
  const remaining=receipts[0]?3:2
  assert.ok(await addUserCredit(second,account,input(after.revision,remaining),b))
  const current=await read()
  assert.equal(current.total,3)
  assert.equal(current.balance,6)
  assert.equal(await sql('select count(*) from admin_audit_log'),'3')
  console.log('PASS restart, blocked both stale submissions and reached $6 after fresh review')
  const change={...input(current.revision,-0.15),type:'debit'}
  await assert.rejects(addUserCredit(adapter(sql,'lost_ack',true),account,change,a),/lost response/)
  await restart()
  assert.equal(await addUserCredit(second,account,change,b),null)
  const final=await read()
  assert.equal(final.total,4)
  assert.equal(final.balance,5.85)
  assert.equal(final.hold,'receipt')
  assert.equal(await addUserCredit(first,account,input(final.revision,1),a),null)
  assert.deepEqual(await read(),final)
  assert.equal(await sql('select count(*) from admin_audit_log'),'3')
  assert.equal(await sql('select count(*) from user_credits where user_id<>'+value(account)),'0')
  assert.equal(external,0)
  console.log('PASS debit saved once after lost response and second restart. Missing audit event needs review.')
})
