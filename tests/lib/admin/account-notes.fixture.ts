import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { NextRequest } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { alice, bob, staff, stamp, stub } from './history-example'

const origin = 'https://fictional.invalid'
const note = { id:randomUUID(), content:'Fictional note', created_at:stamp }
const body = JSON.stringify({ content:'  '+note.content+'  ' })
const inserts:unknown[] = [], audits:unknown[] = [], resets:unknown[] = []
const email='fictional-owner@example.invalid'
const reads:URL[] = []
const statuses:unknown[] = []
let role='admin', fault='', external=0, profiles=0, lookups=0
let viewer:string|null=staff
const bad = () => Response.json({message:'internal-fiction'},{status:400})

async function transport(input:RequestInfo|URL,init?:RequestInit) {
  const request = new Request(input,init)
  const url = new URL(request.url)
  const q = url.searchParams
  const read = request.method==='GET'
  if (url.origin===origin && read && url.pathname==='/rest/v1/user_profiles') {
    if (q.get('user_id')==='eq.'+staff && q.get('select')==='role,first_name,last_name') {
      return Response.json({role,first_name:'Fictional',last_name:'Staff'})
    }
    if (q.get('user_id')==='eq.'+alice && q.get('select')==='user_id,account_status') {
      return Response.json({user_id:alice,account_status:fault==='stale'?'suspended':'active'})
    }
    if (q.get('user_id')==='eq.'+alice && q.get('select')==='user_id') {
      profiles++
      if (fault==='profile read') return bad()
      return Response.json(fault==='absent' ? [] : [{user_id:fault==='wrong profile' ? bob : alice}])
    }
  }
  if (url.origin===origin && request.method==='PATCH' && url.pathname==='/rest/v1/user_profiles') {
    statuses.push(await request.json())
    if(q.get('user_id')!=='eq.'+alice || q.get('select')!=='user_id,account_status' ||
        q.get('account_status')!=='eq.active') { external++; return bad() }
    if (fault==='disappeared') return Response.json(null)
    if (fault==='interruption') return bad()
    return Response.json({user_id:fault==='wrong account'?bob:alice,
      account_status:fault==='wrong result'?'active':'suspended'})
  }
  if (url.origin===origin && read && url.pathname==='/auth/v1/admin/users/'+alice) {
    lookups++
    return fault==='auth read' ? bad() : Response.json({id:fault==='wrong auth' ? bob : alice,email})
  }
  if (url.origin===origin && request.method==='POST' && url.pathname==='/auth/v1/admin/generate_link') {
    resets.push(await request.json())
    if(fault==='lost') return bad()
    return Response.json({id:fault==='other reset'?bob:alice,email:fault==='email'?'other@example.invalid':email,
      action_link:fault==='absent link'?'':'private-link',verification_type:fault==='purpose'?'invite':'recovery'})
  }
  if (url.origin===origin && url.pathname==='/rest/v1/user_notes') {
    if (read) {
      reads.push(url)
      if (fault==='unreadable') return bad()
      const row = {...note,user_id:alice,author_id:'private-author',
        ...(fault==='other' && {user_id:bob}),...(fault==='invalid' && {id:'bad'}),
        ...(fault==='blank' && {content:'  '}),...(fault==='date' && {created_at:'bad'})}
      const rows = fault==='empty' ? [] : fault==='duplicates' ? [row,row] :
        fault==='older' ? [row,...Array.from({length:49},()=>({...row,id:randomUUID()}))] : [row]
      const count = rows.length + Number(['older','partial'].includes(fault))
      return Response.json(rows,{headers:fault==='count' ? {} :
        {'Content-Range':'0-'+Math.max(0,rows.length-1)+'/'+count}})
    }
    if (request.method==='POST' && q.get('select')==='id,user_id,author_id,content') {
      const entry = await request.json()
      inserts.push(entry)
      if (fault==='interrupted') return bad()
      return Response.json({...entry,id:note.id,...(fault==='note id' && {id:'null'}),
        ...(fault==='owner' && {user_id:bob}),...(fault==='author' && {author_id:bob}),
        ...(fault==='text' && {content:'private-content'})})
    }
  }
  external++
  throw Error('Unplanned request')
}

async function run() {
  global.fetch=async()=>{external++; throw Error('No network')}
  const db = createClient(origin,'fictional-service',{
    auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:transport},
  })
  stub('@/utils/supabase/service',{createServiceClient:()=>db})
  stub('@/lib/auth/middleware',{getAuthenticatedUser:async()=>viewer ? {id:viewer}:null})
  stub('@/lib/admin/audit-logger',{logAdminAction:async(item:unknown)=>{audits.push(item)}})
  const notes=await import('@/app/api/admin/users/[userId]/notes/route')
  const reset=await import('@/app/api/admin/users/[userId]/password-reset/route')
  type Op = 'list'|'add'|'reset'
  type Options={ owner?:string; suffix?:string; value?:string; identity?:string|null; access?:boolean }
  async function request(op:Op,status:number,options:Options={}) {
    const {owner=alice,suffix='',value=op==='add'?body:undefined,identity=viewer,access=false}=options
    const route=op==='reset'?'password-reset':'notes'
    const handler=op==='list' ? notes.GET : op==='add' ? notes.POST : reset.POST
    const response=await handler(new NextRequest(origin+'/api/admin/users/'+owner+'/'+route+suffix,{
      method:op==='list'?'GET':'POST',body:value,headers:{
        ...(identity && {'X-YLS-Viewer':identity}),...(access && {'x-yls-access-only':'1'}),
      },
    }))
    const label=[role,op,status,fault].join(' ')
    assert.equal(response.status,status,label)
    if (op==='list' || (status!==401 && status!==403)) {
      assert.equal(response.headers.get('cache-control'),'private, no-store',label)
    }
    if (response.ok && identity) assert.equal(response.headers.get('X-YLS-Viewer'),'matched',label)
    const text=await response.text()
    assert.doesNotMatch(text,/private-|internal-fiction|author_id|email sent|example\.invalid/i,label)
    if (status!==200 || op!=='list') assert.ok(!text.includes(note.content),label)
    if (status===204) assert.equal(text,'')
    return text ? JSON.parse(text) : null
  }
  for (const op of ['list','add','reset'] as const) {
    viewer=null
    await request(op,401)
    viewer=staff
    role='user'
    await request(op,403)
    role='admin'
    await request(op,409,{identity:bob})
    await request(op,400,{owner:'invalid'})
    await request(op,400,{suffix:'?userId='+bob})
  }
  await request('list',204,{access:true})
  for (const value of ['{','{}','{"content":" "}',JSON.stringify({content:'x'.repeat(5001)}),
    JSON.stringify({content:'x'.repeat(5000)+' '}),
    JSON.stringify({content:note.content,user_id:bob}),JSON.stringify({content:note.content,author_id:bob})]) {
    await request('add',400,{value})
  }
  await request('reset',400,{value:JSON.stringify({userId:bob})})
  assert.equal(profiles+lookups+reads.length+inserts.length+resets.length,0)
  for (fault of ['absent','wrong profile','profile read']) {
    await request('list',fault==='absent'?404:503)
    await request('add',409)
    await request('reset',409)
  }
  assert.equal(lookups+reads.length,0)
  for (fault of ['wrong auth','auth read']) {
    await request('add',409)
    await request('reset',409)
  }
  assert.equal(inserts.length+resets.length,0)
  for (fault of ['other','invalid','duplicates','unreadable','blank','date','partial','count']) await request('list',503)
  fault='empty'
  assert.deepEqual(await request('list',200,{identity:null}),{data:[]})
  fault='older'
  assert.equal((await request('list',200)).data.length,50)
  fault=''
  for (role of ['admin','super_admin']) {
    assert.deepEqual(await request('list',200),{data:[note]})
    const hint=role==='super_admin'?{identity:null}:{}
    assert.deepEqual(await request('add',201,hint),{data:{id:note.id,user_id:alice}})
    assert.deepEqual(await request('reset',200,hint),{success:true,delivery:'unconfirmed',userId:alice})
  }
  for (const url of reads) {
    assert.equal(url.searchParams.get('select'),'id,user_id,content,created_at')
    assert.equal(url.searchParams.get('user_id'),'eq.'+alice)
    assert.equal(url.searchParams.get('limit'),'50')
    assert.equal(url.searchParams.get('order'),'created_at.desc.nullslast,id.desc')
  }
  assert.deepEqual(audits,['user_note_added','user_password_reset','user_note_added','user_password_reset']
    .map(action=>({action,actorId:staff,targetType:'user',targetId:alice})))
  for (fault of ['owner','author','text','interrupted','note id']) {
    const count=inserts.length
    await request('add',409)
    assert.equal(inserts.length,count+1)
    assert.equal(audits.length,4,fault)
  }
  assert.equal(inserts.length,7)
  for (const item of inserts) assert.deepEqual(item,{user_id:alice,author_id:staff,content:note.content})
  for(fault of ['lost','other reset','email','purpose','absent link']){
    await request('reset',409)
    assert.equal(audits.length,4,fault)
  }
  assert.deepEqual(resets,Array.from({length:7},()=>({type:'recovery',email})))
  const account=await import('@/app/api/admin/users/[userId]/route')
  const statusBody=JSON.stringify({status:'suspended',previousStatus:'active'})
  async function checkStatus(expected:number,identity=staff,value=statusBody){
    const response=await account.PATCH(new NextRequest(origin+'/api/admin/users/'+alice,{
      method:'PATCH',headers:{'X-YLS-Viewer':identity},body:value,
    }))
    assert.equal(response.status,expected,fault)
    assert.equal(response.headers.get('cache-control'),'private, no-store')
    if(expected===200) {
      assert.equal(response.headers.get('x-yls-viewer'),'matched')
      assert.deepEqual(await response.json(),{success:true,userId:alice,status:'suspended'})
    } else assert.doesNotMatch(await response.text(),/internal-fiction|private-|example\.invalid/)
  }
  fault=''
  await checkStatus(409,bob)
  for(const value of ['{','{}','{"status":"bad"}',JSON.stringify({status:'suspended',userId:bob})]){
    await checkStatus(400,staff,value)
  }
  for(fault of ['wrong profile','wrong auth','stale'])await checkStatus(409)
  assert.equal(statuses.length,0)
  for(fault of ['wrong account','wrong result','disappeared','interruption'])await checkStatus(409)
  assert.equal(audits.length,4)
  fault=''
  await checkStatus(200)
  assert.equal(audits.length,5)
  assert.equal(statuses.length,5)
  assert.ok(statuses.every(item=>Object.keys(item as object).sort().join(',')==='account_status,updated_at'))
  assert.deepEqual(audits[4],{actorId:staff,action:'user_status_changed',targetType:'user',targetId:alice,
    oldValue:{status:'active'},newValue:{status:'suspended',reason:undefined}})
  assert.equal(external,0)
  console.log('Verified account-notes locally')
}

run().catch(error=>{console.error(error);process.exitCode=1})
