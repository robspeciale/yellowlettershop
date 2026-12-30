import { strict as assert } from 'node:assert'
import { describe,it } from 'mocha'
import { NextRequest, NextResponse } from 'next/server'
import type { ReviewCommand } from '@/lib/reconciliation/contract'

const host = '127.0.0.1:3010'
const origin = 'http://' + host
const route = '/api/admin/reconciliation'
const command:ReviewCommand = {
  caseId:'YLS-1042',version:1,action:'accept',lineId:'SL-402',reason:'variance_verified',
}
function request(body?:string,headers:Record<string,string>={},url=origin+route) {
  return new NextRequest(url,{
    method:body === undefined ? 'GET' : 'POST',
    headers:{host,...(body === undefined ? {} : {origin,'content-type':'application/json'}),...headers},
    body,
  })
}
async function status(response:Response,code:number) {
  assert.equal(response.status,code)
  assert.equal(response.headers.get('cache-control'),'private, no-store')
  const body = await response.text()
  assert(!/private fault|fixture-user|example\.invalid/.test(body))
  return JSON.parse(body)
}

// Isolate authentication and the durable simulation. The request parser and queue schema are real.
async function exercise(run:(api:typeof import('@/app/api/admin/reconciliation/route'),state:{
  access:string; result:string; auth:number; reviews:{actor:string; command?:ReviewCommand}[]
})=>Promise<void>) {
  const env = process.env
  const routePath = require.resolve('@/app/api/admin/reconciliation/route')
  const httpPath = require.resolve('@/lib/reconciliation/http')
  const adminPath = require.resolve('@/lib/admin/require-admin')
  const servicePath = require.resolve('@/lib/reconciliation/service')
  const originals = [routePath,httpPath,adminPath,servicePath].map(path=>({path,saved:require.cache[path]}))
  const reviews:{actor:string; command?:ReviewCommand}[] = []
  const state = { access:'admin',result:'ok',auth:0,reviews }
  async function requireAdmin() {
    state.auth++
    if (state.access === 'unavailable') throw Error('private fault')
    if (state.access === 'anonymous' || state.access === 'customer') {
      return NextResponse.json({error:'Denied.'},{status:state.access==='anonymous'?401:403})
    }
    const email = state.access === 'backup' ? 'Backup@example.invalid' : 'staff@example.invalid'
    return {role:state.access==='super_admin'?'super_admin':'admin',userId:'fixture-user',user:{email}}
  }
  class ReviewConflict extends Error {}
  function review(actor:string,decision?:ReviewCommand) {
    state.reviews.push({actor,command:decision})
    if (state.result === 'stale') throw new ReviewConflict('private fault')
    if (state.result === 'unavailable') throw Error('private fault')
    return {
      actor:state.result==='wrong-actor'?'staff-demo':actor,statement:'Fictional',period:'December',
      rows:[],lines:[],...(state.result==='private'?{internal:'private fault'}:{}),
    }
  }
  try {
    process.env = {...env,NODE_ENV:'development',NEXT_PUBLIC_SUPABASE_URL:'http://127.0.0.1:42440',
      YLS_PILOT_BACKUP_EMAIL:'backup@example.invalid'}
    delete require.cache[routePath]
    delete require.cache[httpPath]
    require.cache[adminPath] = {id:adminPath,filename:adminPath,loaded:true,exports:{requireAdmin}} as NodeModule
    require.cache[servicePath] = {id:servicePath,filename:servicePath,loaded:true,exports:{review,ReviewConflict}} as NodeModule
    await run(await import('@/app/api/admin/reconciliation/route'),state)
  } finally {
    process.env = env
    for (const {path,saved} of originals) {
      if (saved) require.cache[path] = saved
      else delete require.cache[path]
    }
  }
}

describe('Local staff reconciliation access',()=>{
  it('requires development, local Supabase, local host and trusted origin before authentication',()=>exercise(async ({GET,POST},s)=>{
    const development = process.env
    process.env = {...development,NODE_ENV:'production'}
    await status(await GET(request()),404)
    process.env = {...development,NEXT_PUBLIC_SUPABASE_URL:'https://example.invalid'}
    await status(await GET(request()),404)
    process.env = development
    for (const headers of [
      {host:'localhost:3000'}, {host:'example.invalid'}, {forwarded:'host=example.invalid'},
      {'x-forwarded-host':'example.invalid'}, {'x-forwarded-for':'198.51.100.3'},
      {'x-forwarded-port':'3000'}, {'x-forwarded-proto':'https'},
    ] as Record<string,string>[]) await status(await GET(request(undefined,headers)),404)
    await status(await GET(request(undefined,{},'https://example.invalid'+route)),404)
    await status(await GET(request(undefined,{},origin+route+'?actor=other')),400)
    await status(await GET(request(undefined,{'sec-fetch-site':'cross-site'})),403)
    await status(await GET(request(undefined,{origin:'http://example.invalid'})),403)
    for (const from of ['null','http://example.invalid','http://localhost:3010']) {
      await status(await POST(request(JSON.stringify(command),{origin:from})),403)
    }
    const missing = request(JSON.stringify(command))
    missing.headers.delete('origin')
    await status(await POST(missing),403)
    assert.equal(s.auth,0)
    assert.equal(s.reviews.length,0)
  }))

  it('checks staff on every read and decision, including deferred backup and lost access',()=>exercise(async ({GET,POST},s)=>{
    for (const [access,code] of [['anonymous',401],['customer',403],['backup',403],['unavailable',503]] as const) {
      s.access = access
      await status(await GET(request()),code)
      await status(await POST(request(JSON.stringify(command))),code)
    }
    assert.equal(s.reviews.length,0)
    s.access = 'admin'
    const queue = await status(await GET(request()),200)
    assert.match(queue.actor,/^staff-[0-9a-f]{16}$/)
    s.access = 'customer'
    await status(await POST(request(JSON.stringify(command))),403)
    assert.equal(s.reviews.length,1)
    s.access = 'super_admin'
    await status(await POST(request(JSON.stringify(command))),200)
    assert.deepEqual(s.reviews,[{actor:queue.actor,command:undefined},{actor:queue.actor,command}])
    assert.equal(s.auth,11)
  }))

  it('rejects malformed, oversized and client-asserted authority or cost before any write',()=>exercise(async ({POST},s)=>{
    for (const value of ['{','null',' '.repeat(2050)+JSON.stringify(command), ...[
      {actor:'staff-demo'}, {role:'admin'}, {costCents:1}, {version:0}, {version:1.5},
      {lineId:'other'}, {action:'refund'}, {action:'send'}, {reason:'arbitrary text'},
    ].map(change=>JSON.stringify({...command,...change}))]) {
      await status(await POST(request(value)),400)
    }
    await status(await POST(request(JSON.stringify(command),{'content-type':'text/plain'})),400)
    await status(await POST(request(JSON.stringify(command),{'content-length':'2049'})),400)
    assert.equal(s.reviews.length,0)
  }))

  it('returns a conflict without retries and withholds unavailable or inconsistent review responses',()=>exercise(async ({GET,POST},s)=>{
    s.result = 'stale'
    await status(await POST(request(JSON.stringify(command))),409)
    assert.equal(s.reviews.length,1)
    for (const result of ['private','unavailable','wrong-actor']) {
      s.result = result
      await status(await GET(request()),503)
    }
    assert.equal(s.reviews.length,4)
  }))
})
