import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import { NextRequest, NextResponse } from 'next/server'

const host = '127.0.0.1:3010'
const origin = 'http://'+host
const endpoint = origin+'/api/admin/reconciliation/postage'
const probe = {'x-yls-access-only':'1'}
const fixture = {orders:[],documents:[{id:'SIM-POSTAGE-001'}]}

function request(headers:Record<string,string>={},url=endpoint,method='GET') {
  return new NextRequest(url,{method,headers:{host,...headers}})
}

async function check(response:Response,status:number) {
  assert.equal(response.status,status)
  assert.equal(response.headers.get('cache-control'),'private, no-store')
  const body = await response.text()
  if (status===204) return assert.equal(body,'')
  if (status===200) return assert.deepEqual(JSON.parse(body),fixture)
  assert.deepEqual(Object.keys(JSON.parse(body)),['error'])
  assert(!/SIM-|fixture-user|example\.invalid|private fault|orders|documents/i.test(body))
}

type Route = typeof import('@/app/api/admin/reconciliation/postage/route')
type State = {access:string; fault:boolean; calls:string[]}

// Keep the local request checks and backup exclusion real. Only the identity and
// data source are isolated so denied requests can be checked for zero reads.
async function exercise(run:(api:Route,state:State)=>Promise<void>) {
  const env = process.env
  const route = require.resolve('@/app/api/admin/reconciliation/postage/route')
  const admin = require.resolve('@/lib/admin/require-admin')
  const source = require.resolve('@/lib/reconciliation/postage-source')
  const originals = [route,admin,source].map(path=>({path,saved:require.cache[path]}))
  const state:State = {access:'admin',fault:false,calls:[]}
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
    return {role,user,userId:access==='mismatch'?'different':user.id}
  }
  function readPostageBatch(...args:unknown[]) {
    assert.deepEqual(args,[])
    state.calls.push('read')
    if (state.fault) throw Error('private fault')
    return fixture
  }
  try {
    process.env = {...env,NODE_ENV:'development',NEXT_PUBLIC_SUPABASE_URL:'http://127.0.0.1:42440',
      YLS_PILOT_BACKUP_EMAIL:'backup@example.invalid'}
    delete require.cache[route]
    require.cache[admin] = {id:admin,filename:admin,loaded:true,exports:{requireAdmin}} as NodeModule
    require.cache[source] = {id:source,filename:source,loaded:true,exports:{readPostageBatch}} as NodeModule
    await run(await import('@/app/api/admin/reconciliation/postage/route'),state)
  } finally {
    process.env = env
    for (const {path,saved} of originals) {
      if (saved) require.cache[path] = saved
      else delete require.cache[path]
    }
  }
}

describe('Staff postage reconciliation endpoint',()=>{
  it('requires local development and local authentication before any read',()=>exercise(async ({GET},state)=>{
    const local = process.env
    process.env = {...local,NODE_ENV:'production'}
    await check(await GET(request()),404)
    process.env = {...local,NEXT_PUBLIC_SUPABASE_URL:'https://example.invalid'}
    await check(await GET(request()),404)
    process.env = local
    for (const headers of [
      {host:'localhost:3000'},{host:'external.invalid'},{forwarded:'host=external.invalid'},
      {'x-forwarded-host':'external.invalid'},{'x-forwarded-for':'198.51.100.3'},
      {'x-forwarded-port':'443'},{'x-forwarded-proto':'https'},
    ] as Record<string,string>[]) await check(await GET(request(headers)),404)
    await check(await GET(request({},'https://external.invalid/')),404)
    await check(await GET(request({'sec-fetch-site':'cross-site'})),403)
    await check(await GET(request({origin:'https://external.invalid'})),403)
    assert.deepEqual(state.calls,[])
  }))

  it('rejects selection parameters, invalid probes and writes before authentication',()=>exercise(async (api,state)=>{
    for (const query of ['role=admin','tenant=other','job=SIM-001','file=statement','action=approve']) {
      await check(await api.GET(request({},endpoint+'?'+query)),400)
    }
    await check(await api.GET(request({'x-yls-access-only':'0'})),400)
    for (const method of ['POST','PUT','PATCH','DELETE']) {
      assert(!(method in api))
      await check(await api.GET(request({origin},endpoint,method)),405)
    }
    assert.deepEqual(state.calls,[])
  }))

  it('denies invalid staff, team roles and backup identities even with spoofed headers',()=>exercise(async ({GET},state)=>{
    for (const [access,status] of [
      ['anonymous',401],['customer',403],['owner',403],['member',403],['backup',403],
      ['missing',403],['invalid',403],['no-id',403],['mismatch',403],['guest',403],['unavailable',503],
    ] as const) {
      state.access = access
      await check(await GET(request({'x-role':'super_admin','x-actor':'staff-demo'})),status)
      assert.deepEqual(state.calls.splice(0),['authenticate'])
    }
    state.access = 'admin'
    for (const value of [undefined,'invalid']) {
      if (value===undefined) delete process.env.YLS_PILOT_BACKUP_EMAIL
      else process.env.YLS_PILOT_BACKUP_EMAIL = value
      await check(await GET(request()),403)
    }
    assert(!state.calls.includes('read'))
  }))

  it('returns only the fixed batch to either staff role and rechecks revoked sessions',()=>exercise(async ({GET},state)=>{
    for (const role of ['admin','super_admin']) {
      state.access = role
      await check(await GET(request({'x-tenant':'other'})),200)
      await check(await GET(request(probe)),204)
      state.access = 'customer'
      await check(await GET(request(probe)),403)
      await check(await GET(request()),403)
      state.access = 'anonymous'
      await check(await GET(request(probe)),401)
      assert.deepEqual(state.calls.splice(0),['authenticate','read','authenticate','authenticate','authenticate','authenticate'])
    }
  }))

  it('withholds failed reads and keeps the permission probe independent of the source',()=>exercise(async ({GET},state)=>{
    state.fault = true
    await check(await GET(request()),503)
    await check(await GET(request(probe)),204)
    assert.deepEqual(state.calls,['authenticate','read','authenticate'])
  }))
})
