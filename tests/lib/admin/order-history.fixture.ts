import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { mock } from 'node:test'
import * as production from '@/lib/fulfillment/production-record'
import { NextRequest } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { alice,bob,original,other,orderId,person,sample,staff,stamp,stub } from './history-example'

let viewer:string|null=staff, role='admin', fault='', external=0, writes=0
let order:Omit<typeof original,'order_dispatches'> & {order_dispatches:Record<string,unknown>[]} = {...original}
const another={...original,id:randomUUID(),created_by:bob,created_at:null,submitted_at:null,record_count:null,
  total_cost:null,status:null,proof_urls:null,order_dispatches:[],stripe_payment_intent_id:null}
const orders=[order,...Array.from({length:20},()=>({...order,id:randomUUID(),stripe_payment_intent_id:null})),another]
const reads:URL[]=[]
const sensitive=/internal-fiction|private-proof|tracking_numbers|proof_urls|private-log|private-note|charge_ref|supplier_pdf|shipmentNotice|order_dispatches|92864|mock-job-url|\/proofs\//
const endpoint='http://127.0.0.1:3010'
const bad=()=>Response.json({message:'internal-fiction',code:'fiction'},{status:400})

async function transport(input:RequestInfo|URL,init?:RequestInit) {
  const request=new Request(input,init)
  const url=new URL(request.url), q=url.searchParams
  if (url.origin!==endpoint || request.method!=='GET') {writes++;throw Error('Unexpected request')}
  reads.push(url)
  const columns=q.get('select') ?? ''
  const eq=(key:string)=>q.get(key)?.slice(3)
  const first=request.headers.get('accept')?.includes('object+json')
  function page(rows:unknown[],count=rows.length) {
    return Response.json(first ? rows[0] ?? null : rows,
      {headers:{'Content-Range':'0-'+Math.max(rows.length-1,0)+'/'+count}})
  }
  if (url.pathname==='/auth/v1/admin/users/'+alice) {
    if (fault==='missing-contact') return bad()
    return Response.json({id:fault==='contact'? bob : alice,email:'fictional@example.invalid',last_sign_in_at:stamp})
  }
  switch(url.pathname) {
    case '/rest/v1/user_profiles': {
      if (columns==='role,first_name,last_name' && eq('user_id')===viewer) {
        return page([{role,first_name:'Fictional',last_name:'Staff'}])
      }
      if (columns.includes('email') || columns.includes('*')) return bad()
      if (q.get('user_id')?.startsWith('in.')) {
        if (fault==='duplicates') return page([person,person])
        return page(fault==='no-profile' || !q.get('user_id')?.includes(alice) ? [] : [person])
      }
      if (eq('user_id')!==alice) return page([])
      return page([{...person,role:'user',created_at:stamp,account_status:'active',
        user_id:fault==='profile' ? bob : alice,settings:'internal-fiction'}])
    }
    case '/rest/v1/orders': {
      if (fault==='query') return bad()
      orders[0]=order
      const filtered=orders.filter(r=>(!q.has('id') || r.id===eq('id')) &&
        (!q.has('created_by') || r.created_by===eq('created_by')) && (!q.has('status') || r.status===eq('status')))
      const offset=Number(q.get('offset')??0)
      const part=filtered.slice(offset,offset+Number(q.get('limit')??100))
      if (fault==='mixed') return page([another,...part.slice(1)],filtered.length)
      if (fault==='double') return page([order,order,...part.slice(2)],filtered.length)
      if (fault==='short') return page(part.slice(1),filtered.length)
      if (fault==='missing-count') return Response.json(part)
      return page(part,filtered.length)
    }
    case '/rest/v1/refund_operations':
      if (eq('order_id')!==orderId) return bad()
      if (fault==='ledger') return bad()
      return page(fault==='reserved' ? [{id:randomUUID(),order_id:orderId,amount_cents:25,
        intent_id:order.stripe_payment_intent_id,status:'reserved'}] : [])
    case '/rest/v1/admin_audit_log':
      if (eq('target_type')==='user' && eq('target_id')===alice && eq('action')==='user_credit_added') return page([])
      if (fault==='audit-down') return bad()
      return page([{id:randomUUID(),action:'order_status_changed',created_at:stamp,
        target_type:'order',target_id:fault==='audit'?randomUUID():orderId,new_value:{notes:'private-log',status:'completed'}},
        {id:randomUUID(),action:'private-log',created_at:stamp,target_type:'order',target_id:orderId}])
    case '/rest/v1/user_credits': {
      if (fault==='credit-down') return bad()
      const credit={id:randomUUID(),user_id:fault==='credit'?bob:alice,type:'credit',amount:5.45,balance_after:5.45,
        description:'Fictional credit',created_at:stamp,reference_id:'internal-fiction'}
      if (fault==='tied') return page([credit,{...credit,id:randomUUID()}])
      return page(fault==='empty'?[]:[credit])
    }
    case '/rest/v1/user_notes':
      if (fault==='notes-down') return bad()
      return page([{id:randomUUID(),user_id:fault==='note'?bob:alice,content:'Fictional note',created_at:stamp,
        author_id:'private-note'}])
    default: external++; throw Error('Unexpected source')
  }
}

async function run() {
  global.fetch=async()=>{external++;throw Error('No network')}
  const client=createClient(endpoint,'fictional-service',{
    auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:transport},
  })
  stub('@/utils/supabase/service',{createServiceClient:()=>client,createClient:()=>client})
  stub('@/lib/auth/middleware',{getAuthenticatedUser:async()=>viewer ? {id:viewer}:null})
  const listing=await import('@/app/api/admin/orders/route')
  const detail=await import('@/app/api/admin/orders/[orderId]/route')
  const user=await import('@/app/api/admin/users/[userId]/route')
  const credit=await import('@/app/api/admin/users/[userId]/credits/route')
  const {readProductionRecord}=await import('@/lib/fulfillment/production-record')
  assert.equal(readProductionRecord(sample.record.identity),null)
  const paths=[
    [listing.GET,'orders'],[detail.GET,'orders/'+orderId],
    [user.GET,'users/'+alice],[credit.GET,'users/'+alice+'/credits'],
  ] as const
  async function get(index:number,status=200,suffix='',access=false,identity:string|null=viewer) {
    const [handler,path]=paths[index]
    const target=index===3 && suffix==='bad' ? 'users/invalid/credits' : path+suffix
    const response=await handler(new NextRequest(endpoint+'/api/admin/'+target,{headers:{
      ...(identity?{'X-YLS-Viewer':identity}:{}),...(access?{'x-yls-access-only':'1'}:{}),
    }}))
    assert.equal(response.status,status,[index,status,role,fault,suffix].join(' '))
    assert.equal(response.headers.get('cache-control'),'private, no-store')
    if (response.ok && identity) assert.equal(response.headers.get('x-yls-viewer'),'matched')
    const txt=await response.text()
    assert.doesNotMatch(txt,sensitive)
    if (index!==1 || !response.ok) assert.doesNotMatch(txt,/pi_FictionalTest/)
    if (status!==200) assert.doesNotMatch(txt,/Fictional owner|fictional@example|Fictional credit/)
    if (status===204) assert.equal(txt,'')
    return txt ? JSON.parse(txt) : null
  }

  for (const i of [0,1,2,3]) {
    viewer=null
    await get(i,401)
    viewer=staff;role='member'
    await get(i,403)
    await get(i,403,'',true)
    role='super_admin'
    await get(i,409,'',false,other)
    const before=reads.length
    await get(i,204,'',true)
    assert.equal(reads.length,before+1)
    await get(i)
  }
  assert.ok(reads.filter(r=>r.pathname.includes('/orders')).every(({searchParams:q})=>{
    const selected=q.get('select')??''
    return !selected.includes('*') && selected.includes('approved_pdf:metadata->>proof_sha256') &&
      selected.includes('order_dispatches(') && selected.includes('review_hold:package->>reviewHold') &&
      selected.includes('correction:package->trackingCorrection') && q.get('order_dispatches.limit')==='21' &&
      q.get('order_dispatches.order')==='dispatched_at.desc'
  }))
  assert.ok(reads.some(r=>r.pathname.endsWith('/orders') && r.searchParams.get('created_by')==='eq.'+alice))
  for (const r of reads.filter(r=>/user_notes|user_credits/.test(r.pathname))) {
    assert.equal(r.searchParams.get('user_id'),'eq.'+alice)
    assert.doesNotMatch(r.searchParams.get('select')??'',/\*/)
  }
  const event=reads.find(r=>r.pathname.endsWith('/admin_audit_log') && r.searchParams.get('target_type')==='eq.order')?.searchParams
  assert.equal(event?.get('target_id'),'eq.'+orderId)
  assert.equal(event?.get('target_type'),'eq.order')
  assert.doesNotMatch(event?.get('select')??'',/\*|value|actor|metadata/)
  role='admin'
  const home=await get(0)
  assert.equal(home.total,22)
  assert.equal(home.orders[0].displayStatus,'review')
  assert.equal(home.orders[0].user_profiles.full_name,person.full_name)
  assert.equal(home.orders[21].displayStatus,'review')
  assert.equal(home.orders[21].total_cost,null)
  assert.equal(home.orders[21].record_count,null)
  assert.equal(home.orders[21].user_profiles,null)
  const earlier=await get(0,200,'?page=2&limit=20')
  assert.equal(earlier.orders.length,2)
  const cursor=reads.filter(url=>url.pathname.endsWith('/orders')).at(-1)?.searchParams
  assert.equal(cursor?.get('offset'),'20')
  assert.equal(cursor?.get('order'),'created_at.desc.nullslast,id.desc')
  assert.equal((await get(0,200,'?status=completed')).total,21)
  assert.equal((await get(0,200,'?userId='+bob)).total,1)
  for (const q of ['?status=mailed','?limit=1&limit=2','?limit=101','?page=-5','?page=2e2','?sortBy=unknown',
    '?sortOrder=increasing','?userId=invalid','?dateFrom=invalid','?dateFrom=2026-02-05T00:00:00Z&dateTo=2026-01-01T10:00:00Z']) {
    await get(0,400,q)
  }
  for (const i of [1,2,3]) await get(i,400,'bad')
  const one=(await get(1)).data
  assert.equal(one.order.displayStatus,'review')
  assert.equal(one.order.total_cost,2.50)
  assert.equal(one.order.record_count,2)
  assert.equal(one.order.serviceLevel,'full_service')
  assert.equal(one.user.user_id,alice)
  assert.equal(one.payments[0].amount,2.50)
  assert.equal(one.refundReview,false)
  for (fault of ['ledger','reserved']) assert.equal((await get(1)).data.refundReview,true)
  fault=''
  assert.equal(one.timeline[1].action,'other')
  const account=(await get(2)).data
  assert.equal(account.orderCount,21)
  assert.equal(account.orders.length,20)
  assert.equal(account.orders[0].displayStatus,'review')
  assert.equal(account.payments[0].orderId,orderId)
  assert.equal(account.payments[0].linked,true)
  assert.equal(account.payments[1].linked,false)
  assert.equal(account.payments[1].amount_captured,2.5)
  assert.equal(account.payments[0].amount_captured,2.5)
  assert.equal(account.credits.balance,5.45)
  assert.equal(account.email,'fictional@example.invalid')
  assert.equal('lifetimeValue' in account,false)

  fault='no-profile'
  assert.equal((await get(1)).data.user,null)
  fault='missing-contact'
  assert.equal((await get(2)).data.accountVerified,false)
  fault='notes-down'
  assert.equal((await get(2)).data.notes,null)
  for (fault of ['credit-down','tied']) {
    assert.equal((await get(2)).data.credits,null)
    await get(3,503)
  }
  fault='empty'
  assert.equal((await get(3)).data.balance,0)
  fault='audit-down'
  assert.equal((await get(1)).data.timeline,null)
  for (fault of ['profile','contact','mixed','note','credit','short','double','missing-count','query']) await get(2,503)
  for (fault of ['audit','mixed','duplicates','query']) await get(1,503)
  for (fault of ['double','short','query','missing-count','duplicates']) await get(0,503)
  fault='mixed'
  await get(0,503,'?userId='+alice)
  fault=''
  const permission=mock.method(production,'readProductionRecord',()=>sample.record)
  try {
    const check=async(expected:string)=>{
      assert.equal((await get(0)).orders[0].displayStatus,expected)
      assert.equal((await get(1)).data.order.displayStatus,expected)
      assert.equal((await get(2)).data.orders[0].displayStatus,expected)
    }
    await check('completed')
    // A previous unsuccessful send can be hidden behind a recent staging failure.
    const safe=(age:number)=>({id:randomUUID(),order_id:orderId,vendor_id:sample.dispatch.vendor_id,status:'failed',
      dispatched_at:new Date(Date.parse(sample.dispatch.dispatched_at)-age*1000).toISOString(),
      can_retry:true,retry_stage:'file_staging'})
    const staged=Array.from({length:19},(_,index)=>safe(index+1))
    order={...original,order_dispatches:[...original.order_dispatches,...staged]}
    await check('completed')
    order={...original,order_dispatches:[...original.order_dispatches,...staged,safe(20)]}
    await check('review')
    for (const bad of [{review_hold:'excluded_address'},{job_id:'unresolved'},{notice:'pending'},
      {accepted_at:stamp},{supplier_pdf:'b'.repeat(64)},{api_test:false}]) {
      order={...original,order_dispatches:[...original.order_dispatches,safe(1),{...safe(2),...bad}]}
      await check('review')
    }
    for (const change of [
      {created_by:bob},{proof_approved_by:bob},{approved_pdf:'f'.repeat(64)},{amount_captured:50},
      {status:'unsupported'},{total_cost:0},{order_dispatches:[]},{payment_status:'refunded'},
      {order_dispatches:[{...original.order_dispatches[0],api_test:true}]},
      {order_dispatches:[{...original.order_dispatches[0],notice:'pending'}]},
      {order_dispatches:[{...original.order_dispatches[0],review_hold:'exclusions'}]},
      {order_dispatches:[{...original.order_dispatches[0],proof_revision:2}]},
    ]) {
      order={...original,...change}
      if ('created_by' in change) assert.equal((await get(1)).data.order.displayStatus,'review')
      else await check('review')
    }
  } finally {permission.mock.restore()}
  assert.equal(external,0)
  assert.equal(writes,0)
  console.log('Verified staff history, receipts, viewer, private fields and incomplete results')
}

run().catch(error=>{ console.error(error); process.exitCode=1 })
