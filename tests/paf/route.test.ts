import { strict as assert } from 'node:assert'
import { describe,it } from 'mocha'
import { NextRequest,NextResponse } from 'next/server'
import { randomBytes } from 'node:crypto'

describe('local PAF staff route',()=>{
  it('checks the local target, staff auth, trusted origin and commands before any staff action',async()=>{
    const original=process.env
    const routePath=require.resolve('@/app/api/admin/paf/route')
    const adminPath=require.resolve('@/lib/admin/require-admin')
    const originalRoute=require.cache[routePath]
    const originalAdmin=require.cache[adminPath]
    const originalFetch=globalThis.fetch
    let admin=false
    let auth=0
    let requests=0
    const host='127.0.0.1:3010'
    const origin='http://'+host
    function req(body?:unknown,from=origin){
      return new NextRequest(origin+'/api/admin/paf',{method:body?'POST':'GET',
        headers:{host,origin:from,'Content-Type':'application/json'},
        body:body?JSON.stringify(body):undefined})
    }
    try{
      const requireAdmin=async()=>{
        auth++
        return admin?{role:'admin',userId:'fictional',user:{email:'staff@example.invalid'}}:
          NextResponse.json({error:'Access denied'},{status:403})
      }
      delete require.cache[routePath]
      require.cache[adminPath]={id:adminPath,filename:adminPath,loaded:true,exports:{requireAdmin}} as NodeModule
      globalThis.fetch=async(url,init)=>{
        requests++
        assert.equal(url,'http://127.0.0.1:43176/v1/staff')
        const input=JSON.parse(String(init?.body))
        assert.match(input.actor,/^staff-[a-f0-9]{16}$/)
        assert.equal(init?.redirect,'error')
        return Response.json({actor:input.actor,paused:false,rows:[]})
      }
      process.env={...original,NODE_ENV:'production',YLS_PAF_LOCAL_STAFF:randomBytes(32).toString('hex'),
        NEXT_PUBLIC_SUPABASE_URL:'http://127.0.0.1:42440'}
      const {GET,POST}=await import('@/app/api/admin/paf/route')
      assert.equal((await GET(req())).status,404)
      process.env={...process.env,NODE_ENV:'development',NEXT_PUBLIC_SUPABASE_URL:'https://example.invalid'}
      assert.equal((await GET(req())).status,404)
      process.env.NEXT_PUBLIC_SUPABASE_URL='http://127.0.0.1:42440'
      assert.equal((await POST(req({},'http://example.invalid'))).status,403)
      assert.equal(auth,0)
      assert.equal((await GET(req())).status,403)
      admin=true
      assert.equal((await POST(req({action:'approve',actor:'staff-other'}))).status,400)
      assert.equal(requests,0)
      const response=await GET(req())
      assert.equal(response.status,200)
      assert.equal(requests,1)
      assert.equal(response.headers.get('Cache-Control'),'private, no-store')
      assert(!JSON.stringify(await response.json()).includes('fictional'))
      globalThis.fetch=async()=>{throw Error('private fault')}
      const hold=await GET(req())
      assert.equal(hold.status,503)
      assert(!(await hold.text()).includes('private fault'))
    }finally{
      process.env=original
      globalThis.fetch=originalFetch
      if(originalAdmin)require.cache[adminPath]=originalAdmin
      else delete require.cache[adminPath]
      if(originalRoute)require.cache[routePath]=originalRoute
      else delete require.cache[routePath]
    }
  })
})
