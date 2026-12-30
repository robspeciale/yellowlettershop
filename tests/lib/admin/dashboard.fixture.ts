import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { NextRequest } from 'next/server'
import { staff,alice,bob,other,stub } from './history-example'
import { clock,counted,ledger } from './dashboard-example'
import { countResult,analyticsResult,serviceResult } from '@/lib/admin/dashboard-contract'

const origin='http://127.0.0.1:3010'
let viewer:string|null=staff, role='admin', fault='', provider=0
let records=ledger()
const reads:URL[]=[]
const bad=()=>Response.json({message:'synthetic-internal-failure'},{status:400})
let invalid=0
const unexpected=()=>{invalid++;return bad()}

function counts(request:Request,table:string,params:URLSearchParams) {
  if (params.get('select')!=='id' || !request.headers.get('prefer')?.includes('count=exact')) return unexpected()
  const intervals=params.getAll('created_at')
  const totals=table==='orders'?counted.metrics.orders:counted.metrics.users
  let count=totals.total
  if (intervals.length) {
    const start='2027-01-01T00:00:00.000Z'
    if (intervals.includes('gte.2026-12-01T00:00:00.000Z') && intervals.includes('lt.'+start)) count=totals.lastMonth
    else if (intervals.includes('gte.'+start) && intervals.includes('lte.'+clock)) count=totals.thisMonth
    else return unexpected()
  }
  if (fault==='missing count') return new Response(null)
  if (fault==='unavailable' && table==='user_profiles') return new Response(null,{status:400})
  if (fault==='empty') count=0
  if (fault==='clock' && !intervals.length) count=2
  return new Response(null,{headers:{'Content-Range':'*/'+count}})
}

async function transport(input:RequestInfo|URL,init?:RequestInit) {
  const req=new Request(input,init)
  const url=new URL(req.url), params=url.searchParams
  const fields=params.get('select')??''
  const table=url.pathname.split('/').at(-1)??''
  if (url.origin!==origin || !['GET','HEAD'].includes(req.method)) return unexpected()
  reads.push(url)
  if (fields.includes('*') || fields.includes('email') || fields.includes('staff_note')) return unexpected()
  if (table==='user_profiles' && fields==='role,first_name,last_name' && params.get('user_id')==='eq.'+viewer) {
    return Response.json({role,first_name:'Fictional',last_name:'Staff'})
  }
  if (req.method==='HEAD' && ['orders','user_profiles'].includes(table)) return counts(req,table,params)
  const page=(data:unknown[],total=data.length)=>Response.json(data,{headers:{
    'Content-Range':(data.length?'0-'+(data.length-1):'*')+'/'+total,
  }})
  if (table==='orders') {
    if (!fields.includes('paid_live:metadata->order_state->payment->livemode') ||
        !fields.includes('charge_ref:metadata->>charge_id') || !fields.includes('amount_refunded') ||
        !fields.includes('payment_intent:metadata->order_state->payment->>paymentIntentId') ||
        !params.get('or')?.includes('payment_status') ||
        !req.headers.get('prefer')?.includes('count=exact')) return unexpected()
    for (const key of ['payment_amount:metadata->order_state->payment->amount',
      'payment_currency:metadata->order_state->payment->>currency','captured_at','refunded_at']) {
      if (!fields.includes(key)) return unexpected()
    }
    if (fault==='read failed') return bad()
    const rows=records.map(r=>r.order)
    if (fault==='short') return page(rows,1001)
    if (fault==='double') return page([...rows,rows[0]])
    if (fault==='no count') return Response.json(rows)
    return page(rows)
  }
  if (table==='checkout_attempts' && params.get('decision')==='eq.capture') {
    if (fields!=='id,order_id' || !req.headers.get('prefer')?.includes('count=exact')) return unexpected()
    const decided=records.map(r=>({id:r.attempt.id,order_id:r.order.id}))
    // A separate, newly authorized order has no recorded amount. Selecting
    // only capture decisions must leave an unused hold out of the comparison.
    const hold={id:randomUUID(),order_id:randomUUID(),decision:fault==='reserved capture'?'capture':null}
    if (hold.decision===params.get('decision')?.slice(3)) decided.push(hold)
    if (fault==='short decisions') return page(decided,decided.length+1)
    if (fault==='missing decision') return page(decided.slice(1))
    return page(decided)
  }
  if (table==='checkout_attempts' || table==='refund_operations') {
    const scope=params.get('order_id')??''
    if(!scope.startsWith('in.(') || !req.headers.get('prefer')?.includes('count=exact')) return unexpected()
    const group=records.filter(r=>scope.includes(r.order.id))
    if (group.length>40 || group.some(r=>!r.order.paid_live)) return unexpected()
    if (table==='checkout_attempts') {
      if (fault==='attempt') return bad()
      if (fault==='partial') return page(group.slice(1).map(r=>r.attempt))
      return page(group.map(r=>r.attempt))
    }
    if (fault==='refund') return bad()
    const refunds=group.flatMap(r=>r.refunds)
    if (fault==='incomplete') return page(refunds,refunds.length+1)
    if (fault==='wrong order') return page([...refunds,{...refunds[0],order_id:randomUUID()}])
    return page(refunds)
  }
  if (table==='user_profiles' && fields==='user_id,full_name') {
    if (fault==='profile') return bad()
    if (fault==='foreign') return page([{user_id:other,full_name:'Other group'}])
    const keys=params.get('user_id')??''
    return page([{user_id:alice,full_name:' Fictional Violet '},{user_id:bob,full_name:' '}]
      .filter(r=>keys.includes(r.user_id)))
  }
  return unexpected()
}

async function run() {
  global.fetch=async()=>{provider++;throw Error('Offline only')}
  process.env.STRIPE_SECRET_KEY='sk_test_simulated'
  process.env.ACCUZIP_API_KEY='synthetic-never-send'
  Date.now=()=>Date.parse(clock)
  const db=createClient(origin,'fictional-service',{auth:{autoRefreshToken:false,persistSession:false,
    detectSessionInUrl:false},global:{fetch:transport}})
  stub('@/utils/supabase/service',{createServiceClient:()=>db})
  stub('@/lib/auth/middleware',{getAuthenticatedUser:async()=>viewer ? {id:viewer}:null})
  const activity=await import('@/app/api/admin/analytics/route')
  const revenue=await import('@/app/api/admin/analytics/revenue/route')
  const health=await import('@/app/api/admin/health/route')
  const endpoints=[
    [health.GET,'health'], [activity.GET,'analytics?view=counts'],
    [activity.GET,'analytics'], [revenue.GET,'analytics/revenue?days=7'],
  ] as const
  const get=async (index:number,status=200,override?:string,check=false,id=viewer)=>{
    const [fn,url]=endpoints[index]
    const res=await fn(new NextRequest(origin+'/api/admin/'+(override??url),
      {headers:{...(id?{'X-YLS-Viewer':id}:{}),...(check?{'x-yls-access-only':'1'}:{})}}))
    assert.equal(res.status,status,[index,role,fault,override].join(' '))
    assert.equal(res.headers.get('cache-control'),'private, no-store')
    if (res.ok) assert.equal(res.headers.get('x-yls-viewer'),'matched')
    const body=await res.text()
    assert.doesNotMatch(body,/synthetic|internal-failure|sk_test|pi_|re_|ch_|attempt_ref|charge_ref|livemode|metadata|@|Other group/)
    if (!res.ok) {
      assert.deepEqual(Object.keys(JSON.parse(body)),['error'])
      assert.doesNotMatch(body,/Fictional Violet|217\.5|197|999\.99/)
    }
    // A timestamp may contain the same three digits as a dollar amount.
    // Enforce the entire allowed response instead of searching date text.
    if (res.status===200 && index===0) serviceResult.parse(JSON.parse(body))
    if (res.status===200 && index===1) countResult.parse(JSON.parse(body))
    if (status===204) assert.equal(body,'')
    return body?JSON.parse(body):null
  }
  for(const i of [0,1,2,3]) {
    viewer=null
    await get(i,401)
    viewer=staff
    for(role of ['user','owner','member']) await get(i,403)
    for(role of ['admin','super_admin']) {
      await get(i,409,undefined,false,other)
      const before=reads.length
      await get(i,204,undefined,true)
      assert.equal(reads.length,before+1)
      await get(i)
    }
  }
  for(const suffix of ['analytics?days=0','analytics?days=7&days=90','analytics?userId='+alice,
    'analytics/revenue?days=5a','analytics/revenue?days=366','analytics/revenue?days=0&days=7','health?live=1']){
    await get(suffix.startsWith('health')?0:suffix.includes('revenue')?3:2,400,suffix)
  }
  reads.length=0
  const result=serviceResult.parse(await get(0))
  assert.equal(result.data.services[1].status,'unchecked')
  assert.equal(provider,0)
  assert.equal(reads.length,1)
  const summary=countResult.parse(await get(1))
  assert.deepEqual(summary.data,counted)
  assert.ok(reads.every(url=>['id','role,first_name,last_name'].includes(url.searchParams.get('select')??'')))
  for (fault of ['empty','missing count','unavailable','clock']) {
    const {data:{metrics}}=countResult.parse(await get(1))
    if (fault==='empty') assert.equal(metrics.orders.total,0)
    else if (fault==='clock') assert.equal(metrics.orders.thisMonth,null)
    else if (fault==='missing count') assert.equal(metrics.orders.total,null)
    else {
      assert.equal(metrics.users.total,null)
      assert.equal(metrics.orders.total,1001)
    }
  }
  fault=''
  const payments=async(days=30)=>analyticsResult.parse(await get(2,200,'analytics?days='+days)).data.payments
  for(const days of [1,7,30,90,365]){
    const p=await payments(days)
    assert.ok(p.state==='recorded')
    assert.deepEqual(p.revenue,{total:209.34,thisMonth:12.34,lastMonth:197})
    assert.equal(p.capturedOrders,3)
    assert.equal(p.averageOrderValue,69.78)
    assert.equal(p.timeline.length,days)
    assert.deepEqual(p.timeline.at(-1),{date:'2027-01-02',revenue:0,orders:1})
    assert.deepEqual(p.topCustomers,[
      {userId:alice,fullName:'Fictional Violet',orderCount:2,totalSpent:209.34},
      {userId:bob,fullName:null,orderCount:1,totalSpent:0},
    ])
    if (days===7) {
      assert.deepEqual((await get(3)).data,p.timeline)
      assert.deepEqual(p.timeline.at(-3),{date:'2026-12-31',revenue:197,orders:1})
      assert.deepEqual(p.timeline.at(-2),{date:'2027-01-01',revenue:12.34,orders:1})
    }
  }
  for (fault of ['empty','reserved capture','short decisions','missing decision','short','no count','double','attempt','partial','refund','incomplete','wrong order','read failed','foreign']) {
    assert.deepEqual(await payments(),{state:'review'},fault)
    if (!['foreign','empty'].includes(fault)) await get(3,503)
  }
  fault='profile'
  const unlinked=await payments()
  assert.ok(unlinked.state==='recorded')
  assert.ok(unlinked.topCustomers.every(c=>c.fullName===null))
  fault=''
  for (const change of [
    {payment_amount:15},{payment_currency:'eur'},{refunded_at:null},
    {refunded_at:'2026-12-31T23:59:00Z'},{refunded_at:'2027-01-03T00:00:00Z'},
    {paid_live:null},{paid_live:'true'},{captured_at:null},{captured_at:'2099-01-01T00:00:00Z'},
    {created_by:other},{payment_status:'disputed'},{amount_captured:217.501},
    {amount_authorized:15},{amount_refunded:1},{quote_ref:'d'.repeat(64)},{charge_ref:null},
    {payment_intent:'pi_Other'},{attempt_ref:randomUUID()},
  ]) {
    records=ledger()
    Object.assign(records[0].order,change)
    assert.deepEqual(await payments(),{state:'review'},Object.keys(change)[0])
    await get(3,503)
  }
  records=ledger()
  records[1].order.refunded_at=clock
  assert.deepEqual(await payments(),{state:'review'})
  await get(3,503)
  for(const change of [{status:'pending'},{status:'reserved'},{provider_id:null},{amount_cents:1}]) {
    records=ledger()
    Object.assign(records[0].refunds[0],change)
    assert.deepEqual(await payments(),{state:'review'})
  }
  const before=reads.length
  records=Array.from({length:41},()=>ledger()[0])
  const many=await payments()
  assert.ok(many.state==='recorded')
  assert.equal(many.capturedOrders,41)
  assert.equal(many.revenue.total,41*197)
  assert.equal(reads.slice(before).filter(u=>u.pathname.endsWith('refund_operations')).length,2)
  records[40].refunds[0].provider_id=records[0].refunds[0].provider_id
  assert.deepEqual(await payments(),{state:'review'})
  records=ledger().slice(-1)
  const noLive=await payments()
  assert.ok(noLive.state==='recorded')
  assert.equal(noLive.capturedOrders,0)
  assert.equal(noLive.averageOrderValue,null)
  assert.equal(noLive.revenue.total,0)
  assert.deepEqual(noLive.topCustomers,[])
  assert.equal(invalid,0)
  assert.equal(provider,0)
  console.log('Verified staff dashboard routes, counts, recorded amounts, permissions and no provider calls')
}
run().catch(error=>{console.error(error);process.exitCode=1})
