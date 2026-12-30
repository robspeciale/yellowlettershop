import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import { NextRequest, NextResponse } from 'next/server'

const host = '127.0.0.1:3010'
const origin = 'http://'+host
const endpoint = origin+'/api/admin/reconciliation/credit-recovery'

function request(headers:Record<string,string>={},url=endpoint,method='GET') {
  return new NextRequest(url,{method,headers:{host,...headers}})
}

async function expectStatus(response:Response,status:number) {
  assert.equal(response.status,status)
  assert.equal(response.headers.get('cache-control'),'private, no-store')
  const text = await response.text()
  assert(!/private fault|fixture-user|example\.invalid|staff-demo|[a-f0-9]{64}|[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}/i.test(text))
  assert(!/"(?:actor|email|userId|signature|seal|key|authority|token|requestId|approvalId|pid|path)"\s*:/i.test(text))
  if (status!==200) assert(!/SIM-|timeline"\s*:|events"\s*:/i.test(text))
  return JSON.parse(text)
}

type Route = typeof import('@/app/api/admin/reconciliation/credit-recovery/route')
type State = {access:string; result:string; calls:string[]}

// Use the actual local guard, staff exclusion and timeline contract. Replace only
// authentication and the source boundary, then restore both for later suites.
async function exercise(run:(api:Route,state:State)=>Promise<void>) {
  const env = process.env
  const route = require.resolve('@/app/api/admin/reconciliation/credit-recovery/route')
  const admin = require.resolve('@/lib/admin/require-admin')
  const source = require.resolve('@/lib/reconciliation/credit-timeline-source')
  const redstone = require.resolve('@/lib/reconciliation/redstone-timeline-source')
  const batchRoute = require.resolve('@/app/api/admin/reconciliation/batch-recovery/route')
  const batch = require.resolve('@/lib/reconciliation/batch-timeline-source')
  const originals = [route,admin,source,redstone,batchRoute,batch].map(path=>({path,saved:require.cache[path]}))
  const state:State = {access:'admin',result:'ok',calls:[]}
  async function requireAdmin() {
    state.calls.push('authenticate')
    const {access} = state
    if (access==='unavailable') throw Error('private fault')
    if (access==='anonymous' || access==='customer') {
      return NextResponse.json({error:'Denied.'},{status:access==='anonymous'?401:403})
    }
    const email = access==='backup' ? 'BACKUP@example.invalid' :
      access==='missing' ? undefined : access==='invalid' ? 'invalid' : 'staff@example.invalid'
    const role = ['owner','member','super_admin'].includes(access) ? access : 'admin'
    const user = {id:access==='no-id'?'':'fixture-user',email,is_anonymous:access==='guest'}
    return {role,userId:user.id,user,email:email??'',fullName:null}
  }
  try {
    process.env = {...env,NODE_ENV:'development',NEXT_PUBLIC_SUPABASE_URL:'http://127.0.0.1:42440',
      YLS_PILOT_BACKUP_EMAIL:'backup@example.invalid'}
    const actual = await import('@/lib/reconciliation/credit-timeline-source')
    const supplier = await import('@/lib/reconciliation/redstone-timeline-source')
    const planner = await import('@/lib/reconciliation/batch-timeline-source')
    function readBatchTimeline() {
      state.calls.push('batch')
      if(state.result==='unavailable') throw Error('private fault')
      if(state.result==='empty') return null
      const data=planner.readBatchTimeline()
      return state.result==='private'?{...data,signature:'private fault'}:data
    }
    function readRedstoneTimeline() {
      state.calls.push('redstone')
      if (state.result==='unavailable') throw Error('private fault')
      if (state.result==='empty') return null
      const timeline=supplier.readRedstoneTimeline()
      return state.result==='private'?{...timeline,seal:'private fault'}:timeline
    }
    function readCreditTimeline() {
      state.calls.push('read')
      if (state.result==='unavailable') throw Error('private fault')
      if (state.result==='empty') return null
      const result = actual.readCreditTimeline()
      if (state.result==='private') {
        const copy = structuredClone(result)
        assert(copy && copy.events.length>0)
        Object.assign(copy.events[0],{signature:'private fault'})
        return copy
      }
      return result
    }
    delete require.cache[route]
    delete require.cache[batchRoute]
    require.cache[batch] = {id:batch,filename:batch,loaded:true,exports:{...planner,readBatchTimeline}} as NodeModule
    require.cache[admin] = {id:admin,filename:admin,loaded:true,exports:{requireAdmin}} as NodeModule
    require.cache[source] = {id:source,filename:source,loaded:true,exports:{...actual,readCreditTimeline}} as NodeModule
    require.cache[redstone] = {id:redstone,filename:redstone,loaded:true,exports:{...supplier,readRedstoneTimeline}} as NodeModule
    await run(await import('@/app/api/admin/reconciliation/credit-recovery/route'),state)
  } finally {
    process.env = env
    for (const {path,saved} of originals) {
      if (saved) require.cache[path] = saved
      else delete require.cache[path]
    }
  }
}

describe('Staff batch recovery timeline endpoint',()=>{
  const url=origin+'/api/admin/reconciliation/batch-recovery'
  const probe={'x-yls-access-only':'1'}
  it('permits local GET only and never accepts supplied authority or reservation IDs',()=>exercise(async (_,state)=>{
    const api=await import('@/app/api/admin/reconciliation/batch-recovery/route')
    for(const method of ['POST','PUT','PATCH','DELETE']) {
      assert(!(method in api))
      await expectStatus(await api.GET(request({},url,method)),405)
    }
    await expectStatus(await api.GET(request({},url+'?reservation=SIM-BATCH-01')),400)
    await expectStatus(await api.GET(request({'x-yls-access-only':'0'},url)),400)
    await expectStatus(await api.GET(request({'sec-fetch-site':'cross-site'},url)),403)
    await expectStatus(await api.GET(request({'x-forwarded-for':'198.51.100.5'},url)),404)
    const local=process.env
    process.env={...local,NODE_ENV:'production'}
    await expectStatus(await api.GET(request({},url)),404)
    process.env={...local,NEXT_PUBLIC_SUPABASE_URL:'https://example.invalid'}
    await expectStatus(await api.GET(request({},url)),404)
    assert.deepEqual(state.calls,[])
  }))

  it('checks the current role for every read and probe and denies revoked or unverified staff',()=>exercise(async (_,state)=>{
    const {GET}=await import('@/app/api/admin/reconciliation/batch-recovery/route')
    for(const role of ['admin','super_admin']) {
      state.access=role
      const {timeline}=await expectStatus(await GET(request({},url)),200)
      assert.equal(timeline.batch,'SIM-BATCH-01')
      assert.equal(timeline.events.length,7)
      const checked=await GET(request(probe,url))
      assert.equal(checked.status,204)
      assert.equal(checked.headers.get('cache-control'),'private, no-store')
      assert.equal(await checked.text(),'')
      assert.deepEqual(state.calls.splice(0),['authenticate','batch','authenticate'])
    }
    for(const role of ['customer','anonymous','guest','member','owner','no-id','missing','invalid','backup','unavailable']) {
      state.access=role
      for(const headers of [{},probe]) await expectStatus(await GET(request({...headers,'x-role':'admin'},url)),
        role==='anonymous'?401:role==='unavailable'?503:403)
      assert.deepEqual(state.calls.splice(0),['authenticate','authenticate'])
    }
    state.access='admin'
    state.result='empty'
    assert.deepEqual(await expectStatus(await GET(request({},url)),200),{timeline:null})
    for(const result of ['private','unavailable']) {
      state.result=result
      await expectStatus(await GET(request({},url)),503)
    }
    delete process.env.YLS_PILOT_BACKUP_EMAIL
    await expectStatus(await GET(request({},url)),403)
  }))
})

describe('Staff credit recovery timeline endpoint',()=>{
  it('requires local development and local Supabase before authentication or data access',()=>exercise(async ({GET},state)=>{
    const local = process.env
    process.env = {...local,NODE_ENV:'production'}
    await expectStatus(await GET(request()),404)
    process.env = {...local,NEXT_PUBLIC_SUPABASE_URL:'https://example.invalid'}
    await expectStatus(await GET(request()),404)
    process.env = local
    for (const headers of [
      {host:'localhost:3000'},{host:'external.invalid'},{forwarded:'host=external.invalid'},
      {'x-forwarded-host':'external.invalid'},{'x-forwarded-for':'198.51.100.3'},
      {'x-forwarded-port':'443'},{'x-forwarded-proto':'https'},
    ] as Record<string,string>[]) await expectStatus(await GET(request(headers)),404)
    await expectStatus(await GET(request({},'https://external.invalid/')),404)
    await expectStatus(await GET(request({'sec-fetch-site':'cross-site'})),403)
    await expectStatus(await GET(request({origin:'https://external.invalid'})),403)
    for (const query of ['role=admin','actor=staff-demo','credit=SIM-CN-001','action=approve']) {
      await expectStatus(await GET(request({},endpoint+'?'+query)),400)
    }
    assert.deepEqual(state.calls,[])
  }))

  it('exposes no write handlers and refuses a direct mutation before reading',()=>exercise(async (api,state)=>{
    for (const method of ['POST','PUT','PATCH','DELETE']) {
      assert(!(method in api))
      await expectStatus(await api.GET(request({origin},endpoint,method)),405)
    }
    assert.deepEqual(state.calls,[])
  }))

  it('withholds all history for denied, unverified or invalid staff identities',()=>exercise(async ({GET},state)=>{
    for (const [access,status] of [
      ['anonymous',401],['customer',403],['owner',403],['member',403],['backup',403],
      ['missing',403],['invalid',403],['no-id',403],['guest',403],['unavailable',503],
    ] as const) {
      state.access = access
      await expectStatus(await GET(request({'x-role':'super_admin','x-actor':'staff-demo'})),status)
      assert.deepEqual(state.calls.splice(0),['authenticate'])
    }
    state.access = 'admin'
    for (const value of [undefined,'invalid']) {
      if (value===undefined) delete process.env.YLS_PILOT_BACKUP_EMAIL
      else process.env.YLS_PILOT_BACKUP_EMAIL = value
      await expectStatus(await GET(request()),403)
    }
    assert(!state.calls.includes('read'))
  }))

  it('checks access on every request, including after revocation, without exposing authority records',()=>exercise(async ({GET},state)=>{
    const first = await expectStatus(await GET(request()),200)
    assert.deepEqual(Object.keys(first),['timeline'])
    assert.equal(first.timeline.credit,'SIM-CN-001')
    assert.equal(first.timeline.receipt,'SIM-003')
    assert.deepEqual(first.timeline.events.map((event:{kind:string})=>event.kind),
      ['evidence','first-approval','interruption','fresh-evidence','second-approval','confirmation'])
    state.access = 'customer'
    await expectStatus(await GET(request()),403)
    state.access = 'super_admin'
    const next = await expectStatus(await GET(request()),200)
    assert.deepEqual(next,first)
    assert.deepEqual(state.calls,['authenticate','read','authenticate','authenticate','read'])
  }))

  it('rechecks only the role without reading credit records or disclosing the staff identity',()=>exercise(async ({GET},state)=>{
    const probe = ()=>GET(request({'x-yls-access-only':'1'}))
    const response = await probe()
    assert.equal(response.status,204)
    assert.equal(response.headers.get('cache-control'),'private, no-store')
    assert.equal(await response.text(),'')
    state.access='customer'
    await expectStatus(await probe(),403)
    state.access='backup'
    await expectStatus(await probe(),403)
    state.access='anonymous'
    await expectStatus(await probe(),401)
    assert.deepEqual(state.calls,['authenticate','authenticate','authenticate','authenticate'])
  }))

  it('returns only the selected Redstone history and denies further access on sign-out or role loss',()=>exercise(async ({GET},state)=>{
    const headers={'x-yls-credit-supplier':'redstone'}
    const probe={...headers,'x-yls-access-only':'1'}
    for (const role of ['admin','super_admin']) {
      state.access=role
      const data=await expectStatus(await GET(request(headers)),200)
      assert.deepEqual(Object.keys(data),['timeline'])
      assert.equal(data.timeline.credit,'SIM-C18')
      assert.equal(data.timeline.invoice,'SIM-I701')
      assert.equal(data.timeline.events.length,6)
      assert(!/SIM-CN-|SIM-REVIEWER|heldClaim|SIM-REDSTONE-REVIEWER/.test(JSON.stringify(data)))
      const check=await GET(request(probe))
      assert.equal(check.status,204)
      assert.equal(check.headers.get('cache-control'),'private, no-store')
      assert.equal(await check.text(),'')
      assert.deepEqual(state.calls.splice(0),['authenticate','redstone','authenticate'])
    }
    for (const role of ['customer','owner','backup','guest','anonymous']) {
      state.access=role
      for (const input of [headers,probe]) await expectStatus(await GET(request(input)),role==='anonymous'?401:403)
      assert.deepEqual(state.calls.splice(0),['authenticate','authenticate'])
    }
    for (const invalid of ['redstone, accuzip','unknown','']) {
      await expectStatus(await GET(request({'x-yls-credit-supplier':invalid})),400)
    }
    await expectStatus(await GET(request(headers,endpoint,'POST')),405)
    assert.deepEqual(state.calls,[])
    state.access='admin'
    state.result='empty'
    assert.deepEqual(await expectStatus(await GET(request(headers)),200),{timeline:null})
    for (const result of ['private','unavailable']) {
      state.result=result
      await expectStatus(await GET(request(headers)),503)
    }
  }))

  it('distinguishes empty history from broken or private records and never retries a failed read',()=>exercise(async ({GET},state)=>{
    state.result = 'empty'
    assert.deepEqual(await expectStatus(await GET(request()),200),{timeline:null})
    for (const result of ['private','unavailable']) {
      state.result = result
      await expectStatus(await GET(request()),503)
    }
    assert.deepEqual(state.calls,['authenticate','read','authenticate','read','authenticate','read'])
  }))
})
