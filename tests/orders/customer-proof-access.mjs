// Run with Node 22+ from the YLS root after a local build. Loopback only.
// The regular YLS login owns the browser session. This server never signs it in.
import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { execFileSync } from 'node:child_process'
import { parse } from 'dotenv'
import { createClient } from '@supabase/supabase-js'
import { PDFDocument, rgb } from 'pdf-lib'
import { localAccounts } from '../reconciliation/staff-session.mjs'

const local = 'http://127.0.0.1:3010'
const check = (ok, message) => { if (!ok) throw Error(message) }
check(process.argv.length === 3 && process.argv[2] === '--local' && process.env.NODE_ENV !== 'production', 'Local only')
check(execFileSync('docker',['context','show'],{encoding:'utf8'}).trim()==='desktop-linux' && !process.env.DOCKER_HOST &&
  execFileSync('docker',['context','inspect','desktop-linux','-f','{{.Endpoints.docker.Host}}'],{encoding:'utf8'}).trim()==='npipe:////./pipe/dockerDesktopLinuxEngine','Check Docker Desktop')
const config=localAccounts()
const env = parse(readFileSync('.env.local'))
const db = env.NEXT_PUBLIC_SUPABASE_URL
const bucket='design-previews'
const transport = {fetch(url,options) {
  check(new URL(typeof url==='string'?url:url.url??url).origin===new URL(db).origin,'Nonlocal access blocked')
  return fetch(url,{...options,redirect:'error'})
}}
const client=(key)=>createClient(db,key,{global:transport,auth:{persistSession:false,autoRefreshToken:false}})
const admin=client(env.SUPABASE_SERVICE_ROLE_KEY)
const store=admin.storage.from(bucket)
const isPrivate=async()=>check((await admin.storage.getBucket(bucket)).data?.public===false,'Verify private storage')
await isPrivate()
const records=[]
const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
async function prepare(label,password) {
  const email='yls-proof-'+randomUUID()+'@example.invalid'
  const user=(await admin.auth.admin.createUser({email,password,email_confirm:true})).data.user
  check(user?.email===email,'Account setup failed')
  const account={email,label,owner:user.id,orders:[]}
  records.push(account)
  const profile=await admin.from('user_profiles').select('role').eq('user_id',user.id).single()
  check(profile.data?.role==='user','Customer role required')
  const auth=client(env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
  check((await auth.auth.signInWithPassword({email,password})).data.user?.id===user.id,'Verify synthetic identity')
  account.auth=auth
  for(const legacy of [false,true]) {
    const id=randomUUID()
    const pdf=await PDFDocument.create()
    const page=pdf.addPage([432,288])
    page.drawText('FICTIONAL PROOF',{x:30,y:226,size:24})
    page.drawText(label+' '+(legacy?'ARCHIVE':'REVIEW'),{x:30,y:130,size:32,color:legacy?rgb(0.1,0.4,0.2):rgb(0.2,0.2,0.7)})
    page.drawText('LOCAL ONLY - DO NOT MAIL',{x:30,y:40,size:14})
    const back=pdf.addPage([432,288])
    back.drawText(label+' BACK',{x:35,y:155,size:32})
    back.drawText('FICTIONAL - DO NOT MAIL',{x:35,y:65,size:14})
    const bytes=Buffer.from(await pdf.save())
    const revision=digest(bytes)
    const name=user.id+'/proofs/order-'+id+(legacy?'':'-'+revision)+'.pdf'
    const put=await store.upload(name,bytes,{contentType:'application/pdf',upsert:false,cacheControl:'0'})
    check(!put.error && put.data?.path===name,'Fictional proof setup failed')
    const order={name,id,revision,legacy}
    account.orders.push(order)
    const save=await admin.from('orders').insert({id,created_by:user.id,status:'submitted',payment_status:'pending',
      total_cost:0,record_count:(label==='ALPHA'?100:200)+(legacy?1:0),mail_class:'first_class',proof_urls:[name],
      metadata:legacy?{}:{proof_sha256:revision},proof_approved_at:legacy?new Date().toISOString():null})
    check(!save.error,'Order fixture failed')
    order.saved=true
  }
}

async function cleanup() {
  for(const {owner,email,orders,auth} of records) {
    check((await admin.auth.admin.getUserById(owner)).data.user?.email===email,'Identity mismatch on cleanup')
    for(const {name,id,saved} of orders) {
      if(saved) {
        const result=await admin.from('orders').delete().eq('id',id).eq('created_by',owner).select('id')
        check(!result.error && result.data?.[0]?.id===id,'Verify local order cleanup')
      }
      check((await store.remove([name])).data?.[0]?.name===name,'Verify test file cleanup')
    }
    const left=await store.list(owner+'/proofs')
    const remaining=await admin.from('orders').select('id').eq('created_by',owner)
    check(left.data?.length===0 && remaining.data?.length===0,'Check local fixture removal')
    if(auth)await auth.auth.signOut({scope:'local'})
    check(!(await admin.auth.admin.deleteUser(owner)).error,'Account cleanup')
    const profiles=await admin.from('user_profiles').select('user_id').eq('user_id',owner)
    check(profiles.data?.length===0 && (await admin.auth.admin.getUserById(owner)).error?.status===404,'Verify account removal')
  }
  console.log('Removed and verified '+records.length+' disposable customers, their orders and PDFs')
}

async function probe() {
  await isPrivate()
  let leaks=0
  const guest=client(env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
  const request=async(url,who)=>{
    const dest=new URL(url,local)
    check([local,new URL(db).origin].includes(dest.origin),'Unexpected destination')
    const headers={}
    if(who)headers.authorization='Bearer '+(await who.auth.auth.getSession()).data.session.access_token
    return fetch(dest,{headers,redirect:'error',cache:'no-store'})
  }
  for(const me of records) {
    const other=records.find(x=>x!==me)
    const list=await request('/api/orders',me)
    const items=(await list.json()).orders
    check(list.ok && items?.length===2 && items.every(o=>me.orders.some(x=>x.id===o.id)),'List isolation')
    const dbView=await me.auth.from('orders').select('id').in('id',records.flatMap(x=>x.orders.map(o=>o.id)))
    check(dbView.data?.length===2 && dbView.data.every(o=>me.orders.some(x=>x.id===o.id)),'Database isolation')
    for(const order of me.orders) {
      const path='/api/orders/'+order.id
      const own=await request(path,me)
      const {order:detail}=await own.json()
      check(own.ok && detail?.id===order.id && detail?.proofUrl && (!order.legacy?detail.proofRevision===order.revision:true),'Owner detail failed')
      const expected=path+'/proof'+(order.legacy?'':'?revision='+order.revision)
      check(detail.proofUrl===expected && items.find(x=>x.id===order.id)?.proofUrl===expected,'Only return the authenticated address')
      check(!JSON.stringify([detail,items]).includes(me.owner),'No storage paths in order responses')
      const foreign=await request(path,other)
      const out=await request(path)
      check(foreign.status===404 && (await foreign.text())===JSON.stringify({error:'Order not found'}) && out.status===401,'Wrong account detail')
      const direct=await other.auth.storage.from(bucket).download(order.name)
      const anon=await guest.storage.from(bucket).download(order.name)
      check(!direct.data && !anon.data && direct.error && anon.error,'Storage path unexpectedly readable')
      const statuses=[]
      for(const who of [me,other,null]) {
        const r=await request(detail.proofUrl,who)
        const match=digest(new Uint8Array(await r.arrayBuffer()))===order.revision
        statuses.push(r.status+(match?' PDF':' denied'))
        if(who===me)check(match && r.status===200 && r.headers.get('cache-control')?.includes('no-store') &&
          r.headers.get('content-type')==='application/pdf' && !r.headers.get('location'),'Owner PDF or response headers mismatch')
        else if(match || r.status!==(who?404:401)) leaks++
      }
      console.log(me.label,order.legacy?'archive':'review','order detail 200/404/401, direct storage denied, copied link owner/other/guest',statuses)
    }
  }
  if (leaks) {
    process.exitCode=1
    console.log('Failed proof isolation checks:',leaks)
  } else console.log('All copied proof links protected')
}

// Reuse the local build. Clear external integrations and admit only read requests
// to the regular app. The one setup form has no access to session cookies.
for(const file of ['.env','.env.local','.env.production','.env.production.local']){
  try { for(const k of Object.keys(parse(readFileSync(file)))) process.env[k]='' }
  catch(error){if(error.code!=='ENOENT')throw error}
}
Object.assign(process.env,{NODE_ENV:'production',NEXT_TELEMETRY_DISABLED:'1',NEXT_PUBLIC_APP_URL:local,REDSTONE_API_TEST:'true'})
config.configure()
const {default:next}=await import('next')
const app=next({dev:false,hostname:'127.0.0.1',port:3010})
await app.prepare()
const handle=app.getRequestHandler()
const code=String(randomInt(100000,1000000))
const pair='proof-test-'+randomBytes(20).toString('hex')+'='+randomBytes(20).toString('hex')
let values, paired=false, bound=false
async function respond(req,res) {
  const {method,url}=req
  const path=url.split('?')[0]
  const reject=()=>res.writeHead(403,{'Cache-Control':'no-store'}).end()
  if(req.headers.host!=='127.0.0.1:3010' || req.headers.origin && req.headers.origin!==local)return reject()
  const cookie=req.headers.cookie??''
  const page=html=>res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none';form-action 'self';frame-ancestors 'none'"}).end(html)
  if(method==='GET' && url==='/__proof/start' && !paired && req.headers['sec-fetch-dest']==='document'){
    if(/sb-.+-auth-token/.test(cookie))return page('Existing sign-in. Stop.')
    paired=true
    res.setHeader('Set-Cookie',pair+'; Path=/; HttpOnly; SameSite=Strict; Max-Age=3600')
    return page('<h1>Local proof test '+code+'</h1><form method="post" action="/__proof/pair"><label>Alpha<input name="a" type="password" autocomplete="new-password"></label><label>Bravo<input name="b" type="password" autocomplete="new-password"></label><button>Prepare fictional profiles</button></form>')
  }
  if(method==='GET' && req.headers.authorization && /^Bearer /.test(req.headers.authorization) && !cookie && /^\/api\/orders(\/|$)/.test(path))return handle(req,res)
  if(!cookie.split(/; */).includes(pair) && !(method==='GET' && !cookie && path.startsWith('/api/orders/')))return reject()
  if(method==='POST' && url==='/__proof/pair' && !bound && !values && req.headers.origin===local &&
    req.headers['sec-fetch-site']==='same-origin' && req.headers['content-type']==='application/x-www-form-urlencoded'){
    let s=''
    for await(const chunk of req){s+=chunk;if(s.length>200)return reject()}
    const data=new URLSearchParams(s)
    const temp=['a','b'].map(k=>data.get(k))
    if(values || bound || temp[0]===temp[1] || !temp.every(v=>/^[a-zA-Z0-9!_-]{30,60}$/.test(v)))return reject()
    values=temp
    return page('Ready to pair '+code+' <a href="/__proof/menu">Continue</a>')
  }
  if(!bound || method!=='GET')return reject()
  if(url==='/__proof/menu')return page('<h1>Fictional accounts</h1>'+records.map(a=>'<p>'+a.label+' '+a.email+'</p>'+a.orders.map(o=>'<a href="/orders/'+o.id+'">'+a.label+(o.legacy?' archive':' review')+'</a> ').join('')).join('')+'<p><a href="/dashboard/orders">My orders</a> <a href="/?auth=login">Sign in first</a></p>')
  if(path.startsWith('/api/')&&!/^\/api\/orders(\/[a-f0-9-]{36}(\/proof)?)?$/.test(path))return reject()
  if(path.startsWith('/api/orders/'))res.once('finish',()=>console.log('Browser order read',res.statusCode))
  res.setHeader('Content-Security-Policy',"default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' blob: http://localhost:42440 http://127.0.0.1:42440; frame-ancestors 'none'; form-action 'self'")
  return handle(req,res)
}
const server=createServer((req,res)=>respond(req,res).catch(()=>{if(!res.headersSent)res.writeHead(500);res.end()}))
await new Promise((yes,no)=>server.once('error',no).listen(3010,'127.0.0.1',yes))
console.log('Ready at '+local+'/__proof/start. Confirm browser code using seed, run check, then stop.')
const input=createInterface({input:process.stdin})
setTimeout(()=>input.close(),50*60_000).unref()
process.on('SIGINT',()=>input.close())
try {
 for await (const line of input) {
  if(line.trim()==='stop') break
  if(line.trim()==='seed '+code && values && !bound) {
    await prepare('ALPHA',values[0])
    await prepare('BRAVO',values[1])
    values=undefined
    bound=true
    console.log('Two disposable ordinary users, four PDFs and four pending-payment fictional orders ready')
  }
  if(line.trim()==='check' && bound) await probe()
 }
} catch {
 console.error('Local proof test stopped. Check the last successful step.')
 process.exitCode=1
} finally {
 server.close()
 server.closeAllConnections()
 await cleanup()
 await app.close()
 process.exit(process.exitCode??0)
}
