// Exercise real staff routes and the Supabase query builder with a private
// in-memory transport. There is no provider, payment or database connection.
import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { NextRequest } from 'next/server'
import { alice,bob,staff,other,stamp,stub } from './history-example'
import { creditReceipt, creditResult } from '@/lib/admin/credit-contract'

type Row=Record<string,unknown>
const origin='http://127.0.0.1:3010'
const rows:Row[]=[],events:Row[]=[]
let viewer:string|null=staff,role='admin',fault='',unexpected=0,attempts=0
const hidden='private-test-value'
const failure=()=>Response.json({message:hidden},{status:400})

async function transport(input:RequestInfo|URL,init?:RequestInit) {
  const req=new Request(input,init)
  const {pathname,searchParams:q,origin:target}=new URL(req.url)
  const selected=q.get('select')??''
  if(origin!==target || selected.includes('*')) {unexpected++;return failure()}
  const table=pathname.split('/').at(-1)
  if(req.method==='GET') {
    if(pathname==='/auth/v1/admin/users/'+alice)return Response.json({id:fault==='auth'?bob:alice})
    if(table==='user_profiles') {
      if(selected==='role,first_name,last_name')return Response.json({role})
      if(q.get('user_id')!=='eq.'+alice || selected!=='user_id') {unexpected++;return failure()}
      if(fault==='profile')return failure()
      return Response.json(fault==='missing'?[]:[{user_id:fault==='owner'?bob:alice}])
    }
    if(table==='admin_audit_log'){
      if(q.get('target_id')!=='eq.'+alice || q.get('action')!=='eq.user_credit_added' ||
          q.get('target_type')!=='eq.user' || q.get('new_value->>entryId')!=='not.is.null' ||
          q.get('limit')!=='1000' || !req.headers.get('prefer')?.includes('count=exact')){
        unexpected++
        return failure()
      }
      if(fault==='auditRead')return failure()
      const found=events.map(e=>{
        const n=e.new_value as Row
        return {id:e.id,actor_id:e.actor_id,target_type:e.target_type,target_id:e.target_id,action:e.action,
          entry_id:n.entryId,entry_type:n.type,entry_amount:n.amount,entry_balance:n.balanceAfter}
      })
      if(found[0] && fault==='bad-actor')found[0].actor_id=other
      if(found[0] && fault==='bad-total')found[0].entry_balance=100
      if(fault==='extra')found.push({...found[0],id:randomUUID()})
      return Response.json(found,{headers:{'content-range':'0-'+Math.max(found.length-1,0)+'/'+found.length}})
    }
    if(table==='user_credits'){
      if(q.get('user_id')!=='eq.'+alice || q.get('limit')!=='1000' ||
        q.get('order')!=='created_at.desc.nullslast,id.desc' ||
        !req.headers.get('prefer')?.includes('count=exact')){unexpected++;return failure()}
      if(fault==='read')return failure()
      const count=fault==='short'?rows.length+1:rows.length
      const result=rows.map((r,i)=>({...r,reference_id:hidden,
        ...(i===0 && fault==='mixed'?{user_id:bob}:{}),
        ...(i===0 && fault==='invalid'?{balance_after:-1}:{})}))
      const headers=new Headers()
      if(fault!=='count')headers.set('content-range','0-'+Math.max(0,rows.length-1)+'/'+count)
      return Response.json(result,{headers})
    }
  }
  if(req.method==='POST') {
    const item=await req.json() as Row
    if(table==='user_credits'){
      attempts++
      if(item.user_id!==alice || item.created_by!==staff || rows.some(r=>r.id===item.id))return failure()
      const saved={...item,created_at:new Date(Date.parse(stamp)+rows.length*1000).toISOString()}
      if(fault==='insert')return failure()
      rows.unshift(saved)
      if(fault==='lost')throw Error(hidden)
      return Response.json(fault==='receipt'?{...saved,user_id:bob}:saved,{status:201})
    }
    if(table==='admin_audit_log'){
      if(fault==='audit')return failure()
      const event={...item,id:randomUUID()}
      events.push(event)
      return Response.json(event,{status:201})
    }
  }
  unexpected++
  return failure()
}

async function run() {
  global.fetch=async()=>{unexpected++;throw Error('No external transport')}
  const db=createClient(origin,'fictional-service',{auth:{persistSession:false,autoRefreshToken:false,
    detectSessionInUrl:false},global:{fetch:transport}})
  stub('@/utils/supabase/service',{createServiceClient:()=>db})
  stub('@/lib/auth/middleware',{getAuthenticatedUser:async()=>viewer?{id:viewer}:null})
  const {GET,POST}=await import('@/app/api/admin/users/[userId]/credits/route')
  const path=origin+'/api/admin/users/'+alice+'/credits'
  const request=(v:string,body?:Row)=>new NextRequest(path,{headers:{'X-YLS-Viewer':v},
    ...(body?{method:'POST',body:JSON.stringify(body)}:{})})
  const read=async(status=200)=>{
    const response=await GET(request(staff))
    assert.equal(response.status,status,fault)
    assert.equal(response.headers.get('cache-control'),'private, no-store')
    const text=await response.text()
    assert.doesNotMatch(text,/private-test-value|created_by|reference_id/)
    return status===200?creditResult.parse(JSON.parse(text).data):null
  }
  const write=async(body:Row,v=staff)=>{
    const response=await POST(request(v,body))
    const text=await response.text()
    assert.doesNotMatch(text,/private-test-value|created_by|reference_id|Fictional adjustment/)
    if(response.status===201) {
      const saved=creditReceipt.parse(JSON.parse(text).data)
      assert.equal(saved.user_id,alice)
      assert.equal(saved.amount,body.amount)
      assert.notEqual(saved.revision,body.revision)
      assert.equal(response.headers.get('cache-control'),'private, no-store')
    }
    return response.status
  }
  const empty=await read()
  assert.ok(empty && empty.total===0)
  const first={type:'credit',amount:1,description:'Fictional adjustment',revision:empty.revision}
  viewer=null
  assert.equal(await write(first),401)
  viewer=staff
  role='member'
  assert.equal(await write(first),403)
  role='admin'
  assert.equal(await write(first,other),409)
  for(const patch of [{amount:0},{amount:1.005},{type:'debit'},{userId:bob},{revision:undefined}]){
    assert.equal(await write({...first,...patch}),400)
  }
  for(fault of ['missing','owner','auth','read','count','short','profile']) {
    assert.equal(await write(first),409,fault)
    if(fault!=='auth')await read(fault==='missing'?404:503)
  }
  assert.equal(attempts,0)
  fault=''
  assert.equal(await write(first),201)
  assert.equal(await write(first),409)
  assert.equal(rows.length,1)
  assert.equal(events.length,1)
  assert.doesNotMatch(JSON.stringify(events),/Fictional adjustment/)
  const before=await read()
  assert.ok(before && before.balance===1)
  const second={...first,amount:2,revision:before.revision}
  for(fault of ['mixed','invalid']) {
    assert.equal(await write(second),409)
    await read(503)
  }
  assert.equal(attempts,1)
  fault=''
  const results=await Promise.all([write(second),write({...second,amount:3})])
  assert.deepEqual(results.sort(),[201,409])
  assert.equal(rows.length,2)
  assert.equal(events.length,2)
  assert.equal((await read())?.balance,1+Number(rows[0].amount))
  role='super_admin'
  const clean=structuredClone(rows)
  for(fault of ['auditRead','bad-actor','bad-total','extra']){
    const unsafe=await read()
    assert.ok(unsafe && unsafe.hold==='receipt')
    assert.equal(await write({...first,revision:unsafe.revision}),409)
    assert.equal(rows.length,clean.length)
  }
  fault=''
  // A subsequent writer bypassing the reviewed sequence cannot clear the hold.
  rows.unshift({...clean[0],id:randomUUID(),created_at:new Date(Date.parse(stamp)+5000).toISOString(),
    amount:1,balance_after:Number(clean[0].balance_after)+1})
  const gap=await read()
  assert.ok(gap && gap.hold==='receipt')
  assert.equal(await write({...first,revision:gap.revision}),409)
  rows.shift()
  for(const failure of ['lost','audit','receipt']) {
    const start=await read()
    assert.ok(start)
    const change={...first,amount:-0.15,type:'debit',revision:start.revision}
    fault=failure
    assert.equal(await write(change),409)
    fault=''
    assert.equal(await write(change),409)
    const end=await read()
    assert.equal(end?.total,start.total+1)
    assert.equal(end?.balance,Math.round((start.balance-0.15)*100)/100)
    assert.equal(end?.hold,'receipt')
    assert.equal(await write({...first,revision:end?.revision}),409)
    // Start the next independent test with its original fictional fixture.
    rows.splice(0,rows.length,...structuredClone(clean))
  }
  const last=await read()
  assert.ok(last)
  fault='insert'
  assert.equal(await write({...first,revision:last.revision}),409)
  fault=''
  assert.deepEqual(await read(),last)
  assert.equal(unexpected,0)
  console.log('Verified credit-entries locally with isolated staff, ledger and audit substitutes')
}
run().catch(error=>{console.error(error);process.exitCode=1})
