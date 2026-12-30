import { strict as assert } from 'node:assert'
import { NextRequest } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { alice, bob, instant, personal, serial } from './examples'

const endpoint='https://tags.invalid'
const tagColumns='id,user_id,created_by,team_id,visibility,is_system,name,description,color,category,sort_order,created_at'
const assetColumns='id,user_id,uploaded_by,team_id,is_public,tags:metadata->tags'
type Row = { id:string; [key:string]:unknown }
type Read = { table:string; start:number; rows:Row[]; total:number|null }
type Entry = {method:string;table:string;params:URLSearchParams}
type Write = Entry & { values:Record<string,unknown> }
export class LostReply extends Error {}
export function tag(n:number,owner=alice,overrides:Record<string,unknown>={}):Row {
  return {...personal(n,owner),created_by:owner,team_id:null,metadata:{private:'internal-fiction'},...overrides}
}
export function asset(n:number,tags:string[]|null,owner=alice):Row {
  return {id:serial(n),user_id:owner,uploaded_by:owner,team_id:null,is_public:false,tags}
}
function stub(name:string,exports:unknown) {
  const file=require.resolve(name)
  require.cache[file]={id:file,filename:file,loaded:true,exports} as NodeModule
}
function conditions(params:URLSearchParams,row:Row) {
  return Array.from(params).every(([key,filter])=>{
    if (['select','order','limit','offset'].includes(key)) return true
    return filter==='is.null' ? row[key]===null : row[key]!=null && filter==='eq.'+row[key]
  })
}
const failure=(status:number)=>Response.json({message:'internal-fiction'},{status})
const project=(row:Row,keys:string)=>Object.fromEntries(keys.split(',').map(k=>[k,row[k]])) as Row

// Only the fictional tables below can respond. No default transport, retries or
// service-role table reads. Keep assertions outside the SDK's error conversion.
export class LocalTags {
  viewer:string|null=alice
  tags:Row[]=[]
  assets:Row[]=[]
  calls:Entry[]=[]
  writes:Write[]=[]
  problems:unknown[]=[]
  onPage?:(read:Read)=>void|Response
  beforeWrite?:(write:Write)=>void|Promise<void>
  afterWrite?:(receipt:Row)=>void|Response

  fetch=async(input:RequestInfo|URL,init?:RequestInit):Promise<Response>=>{
    try {
      const request=new Request(input,init)
      const url=new URL(request.url)
      assert.equal(url.origin,endpoint)
      assert.match(url.pathname,/^\/rest\/v1\/(tags|user_assets)$/)
      const table=url.pathname.split('/').at(-1)!
      const method=request.method
      const params=url.searchParams
      const entry={table,method,params}
      this.calls.push(entry)
      const isTag=table==='tags'
      assert.equal(params.get('select'),isTag?tagColumns:assetColumns)
      if (method==='GET') {
        assert.ok(request.headers.get('prefer')?.includes('count=exact'))
        assert.equal(params.get('order'),'id.asc')
        assert.equal(params.get('limit'),'1000')
        assert.equal(params.get('team_id'),'is.null')
        assert.ok(params.get('user_id')?.startsWith('eq.'))
        if (isTag) {
          assert.equal(params.get('created_by'),params.get('user_id'))
          assert.equal(params.get('visibility'),'eq.private')
          assert.equal(params.get('is_system'),'eq.false')
        } else {
          assert.equal(params.get('uploaded_by'),params.get('user_id'))
          assert.equal(params.get('is_public'),'eq.false')
        }
        const start=Number(params.get('offset'))
        const source=(isTag ? this.tags : this.assets).filter(row=>conditions(params,row))
          .sort((a,b)=>a.id.localeCompare(b.id))
        const keys=isTag?tagColumns:'id,user_id,uploaded_by,team_id,is_public,tags'
        const page:Read={table,start,total:source.length,
          rows:source.slice(start,start+1000).map(row=>project(row,keys))}
        const reply=this.onPage?.(page)
        if (reply) return reply
        const range=page.rows.length ? start+'-'+(start+page.rows.length-1) : '*'
        return Response.json(page.rows,{headers:page.total===null?{}:{'Content-Range':range+'/'+page.total}})
      }
      assert.ok(isTag && ['POST','PATCH'].includes(method))
      const values:Record<string,unknown>=await request.json()
      const write={...entry,values}
      this.writes.push(write)
      await this.beforeWrite?.(write)
      let saved:Row
      if (method==='POST') {
        assert.equal(typeof values.id,'string')
        if (this.tags.some(t=>t.id===values.id ||
          (t.name===values.name && t.user_id===values.user_id && t.team_id===null))) return failure(409)
        saved={...values,id:String(values.id),created_at:instant}
        this.tags.push(saved)
      } else {
        const matches=this.tags.filter(t=>conditions(params,t))
        if (matches.length!==1) return failure(406)
        saved=Object.assign(matches[0],values)
      }
      const receipt=project(saved,tagColumns)
      return this.afterWrite?.(receipt) || Response.json(receipt,{status:method==='POST'?201:200})
    } catch (error) {
      if (error instanceof LostReply) throw error
      this.problems.push(error)
      return failure(400)
    }
  }

  async routes() {
    // This file runs only in a child. Both the cookie and explicit credential
    // clients use the installed Supabase library against the same local double.
    global.fetch=this.fetch
    process.env.NEXT_PUBLIC_SUPABASE_URL=endpoint
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY='fictional-anon'
    const client=createClient(endpoint,'fictional-anon',{
      auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:this.fetch},
    })
    const account=(id:string|null)=>({data:{user:id?{id}:null},error:null})
    stub('@/utils/supabase/server',{
      createServerClient:async()=>client,
      createClient:async()=>({auth:{getUser:async()=>account(this.viewer)}}),
    })
    stub('@/utils/supabase/service',{createServiceClient:()=>({
      auth:{getUser:async(value:string)=>account(value==='fictional-b'?bob:null)},
    })})
    const root=await import('@/app/api/tags/route')
    const item=await import('@/app/api/tags/[id]/route')
    const stats=await import('@/app/api/tags/stats/route')
    const directory=await import('@/app/api/tags/enhanced-stats/route')
    const search=await import('@/app/api/tags/search/route')
    const bulk=await import('@/app/api/tags/bulk/route')
    const actions={
      list:['GET','',root.GET],stats:['GET','/stats',stats.GET],directory:['GET','/enhanced-stats',directory.GET],
      search:['GET','/search',search.GET],find:['POST','/search',search.POST],add:['POST','',root.POST],
      edit:['PATCH','',item.PATCH],remove:['DELETE','',item.DELETE],bulk:['POST','/bulk',bulk.POST],
    } as const
    type Options={id?:string;query?:string;body?:unknown;hint?:string|null;authorization?:string}
    return async(action:keyof typeof actions,status:number|number[],options:Options={})=>{
      const {id=serial(1),query='',body,hint=this.viewer,authorization}=options
      const [method,sub,handler]=actions[action]
      const path=['edit','remove'].includes(action)?'/'+id:sub
      const request=new NextRequest(endpoint+'/api/tags'+path+query,{method,
        body:typeof body==='string'?body:JSON.stringify(body),headers:{
          ...(hint && {'X-YLS-Viewer':hint}),...(authorization && {Authorization:authorization}),
          'Content-Type':'application/json',
        }})
      const response=await handler(request,{params:Promise.resolve({id})})
      assert.deepEqual(this.problems,[])
      assert.ok([status].flat().includes(response.status),action+' expected '+status+' got '+response.status)
      assert.equal(response.headers.get('cache-control'),'private, no-store')
      if (response.ok && hint) assert.equal(response.headers.get('x-yls-viewer'),'matched')
      if (['remove','find','bulk'].includes(action)) assert.equal(request.bodyUsed,false)
      const text=await response.text()
      assert.doesNotMatch(text,/internal-fiction|created_by|team_id|metadata|parent_tag|lastUsed|recentActivity|duplicatesDetected/)
      const returned=JSON.parse(text)
      if (!response.ok) {
        assert.deepEqual(Object.keys(returned).sort(),action==='bulk'?['code','error']:['error'])
        assert.doesNotMatch(text,new RegExp(alice+'|'+bob+'|Label |private-note|sensitive'))
      }
      return returned
    }
  }
}
