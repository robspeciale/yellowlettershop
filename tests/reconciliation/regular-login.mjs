// Run from the YLS root with --local and optionally --redstone or --batch. All sign-in/out operations and cookies
// belong to the regular app. No test login, auth overrides or forwarded credentials.
import { randomBytes, randomInt } from 'node:crypto'
import { createServer } from 'node:http'
import { createInterface } from 'node:readline'
import { mkdir,readFile,writeFile } from 'node:fs/promises'
import { join,resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'dotenv'
import { localAccounts } from './staff-session.mjs'
import { historyBundle, observeSource, page } from './history-page.mjs'

const root=process.cwd()
const redstone=process.argv.length===4 && process.argv[3]==='--redstone'
const batch=process.argv.length===4 && process.argv[3]==='--batch'
if((process.argv.length!==3 && !redstone && !batch) || process.argv[2]!=='--local' || process.env.NODE_ENV==='production' ||
  root!==resolve(fileURLToPath(new URL('../..',import.meta.url)))) throw Error('Local YLS test only')
const accounts=localAccounts()
const dir=join(root,'.cache','yls-regular-login')
await mkdir(join(dir,'app'),{recursive:true})
await writeFile(join(dir,'app','observe.jsx'),observeSource)
const font=join(dir,'offline-font.cjs')
await writeFile(font,`module.exports=new Proxy({}, {get:(_,key)=>String(key).startsWith("https://fonts.googleapis.com/css2?family=Inter")?"/* latin */\\n@font-face {font-family:'Inter';font-style:normal;font-weight:100 900;src:url(https://example.invalid/local.woff2) format('woff2');}":undefined})`)
const system=new Set(['PATH','SYSTEMROOT','COMSPEC','TEMP','TMP','TMPDIR','WINDIR','USERPROFILE',
  'LOCALAPPDATA','APPDATA','HOME','PATHEXT','SYSTEMDRIVE','PROCESSOR_ARCHITECTURE','NUMBER_OF_PROCESSORS'])
for(const key of Object.keys(process.env)) if(!system.has(key.toUpperCase())) delete process.env[key]
// Prevent Next from restoring unrelated provider configuration from project files.
for(const file of ['.env','.env.local','.env.development','.env.development.local']){
  try {
    const names=Object.keys(parse(await readFile(file)))
    for(const key of names) if(!system.has(key.toUpperCase())) process.env[key]=''
  } catch(err){if(err.code!=='ENOENT')throw err}
}
const host='127.0.0.1:3010',origin='http://'+host
Object.assign(process.env,{NODE_ENV:'development',NEXT_TELEMETRY_DISABLED:'1',NEXT_FONT_GOOGLE_MOCKED_RESPONSES:font,
  NEXT_PUBLIC_APP_URL:origin,REDSTONE_API_TEST:'true',NPM_CONFIG_OFFLINE:'true'})
accounts.configure()
const {default:next}=await import('next')
const app=next({dev:true,dir:root,hostname:'127.0.0.1',port:3010})
await app.prepare()
const handle=app.getRequestHandler()
const roles=['admin','super_admin','user']
const start='/__yls/check'
const marker='yls-fixture-'+randomBytes(10).toString('hex')
const token=randomBytes(32).toString('hex')
const number=String(randomInt(100000,1000000))
const timeline='/api/admin/reconciliation/credit-recovery'
const batchHistory='/api/admin/reconciliation/batch-recovery'
const allowedReads=new Set([timeline,'/api/admin/reconciliation'])
if(batch) allowedReads.add(batchHistory)
const dashboard='/dashboard/admin/reconciliation'
let setup=false, pending, bound=false, bundle
const emails=[]
const reject=res=>res.writeHead(403,{'Cache-Control':'private, no-store'}).end()
const links='<p><a href="/">Open YLS</a> <a href="'+dashboard+'">Open dashboard</a> '+
  '<a href="/__yls/history">'+(batch?'Open batch history':redstone?'Open Redstone history':'Open credit history')+'</a> <a href="/__yls/status">Check session</a></p>'
const script=(res,js)=>res.writeHead(200,{'Content-Type':'application/javascript','Cache-Control':'private, no-cache'}).end(js)
async function serve(req,res){
  const url=req.url, path=url.split('?')[0], cookie=req.headers.cookie??''
  const paired=cookie.split(/; */).includes(marker+'='+token)
  const signedIn=/(?:^|; *)sb-[^=;]+-auth-token(?:\.\d+)?=/.test(cookie)
  const document=req.headers['sec-fetch-dest']==='document'
  if(req.headers.host!==host || req.headers.authorization ||
      (req.headers.origin && req.headers.origin!==origin)) return reject(res)
  if(req.method==='GET' && url===start && document){
    if(signedIn)
      return page(res,'<h1>Existing login detected. Stop and use a separate browser.</h1>')
    if(setup && !paired)return reject(res)
    if(!setup)res.setHeader('Set-Cookie',marker+'='+token+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=2400')
    setup=true
    return page(res,'<h1>Disposable local fixtures</h1><p>Browser '+number+'</p>'+
      '<form method="post" action="/__yls/prepare" autocomplete="off">'+roles.map((r,i)=>
        '<label>Temporary value '+(i+1)+' <input type="password" autocomplete="new-password" name="'+r+'"></label>'
      ).join('')+'<button>Prepare fixtures</button></form>')
  }
  if(!paired || !['same-origin','none'].includes(req.headers['sec-fetch-site']??'none'))return reject(res)
  if(req.method==='POST' && url==='/__yls/prepare' && !signedIn && !pending && !bound && document &&
    req.headers.origin===origin && req.headers['sec-fetch-site']==='same-origin' &&
    req.headers['content-type']==='application/x-www-form-urlencoded' && Number(req.headers['content-length'])<=512){
    let text=''
    for await (const chunk of req){text+=chunk;if(text.length>512)return reject(res)}
    const form=new URLSearchParams(text)
    const values=roles.map(r=>form.get(r))
    if(pending || bound || form.size!==3 || new Set(values).size!==3 ||
       !values.every(v=>v && /^[A-Za-z0-9!_-]{28,56}$/.test(v))) return reject(res)
    pending=values
    return page(res,'<p>Ready for terminal confirmation. Browser '+number+'</p><a href="/__yls/menu">Continue</a>')
  }
  if(!bound || req.method!=='GET')return reject(res)
  if(url==='/__yls/menu')return page(res,'<h1>Local navigation</h1>'+emails.map((x,i)=>'<p>'+roles[i]+' '+x+'</p>').join('')+links)
  if(url==='/__yls/status'){
    const identity=await accounts.browserIdentity(cookie)
    return page(res,'<h1>Session verified as '+identity+'</h1><p id="result">Checking access</p>'+links+
      '<script src="/__yls/read.js"></script>')
  }
  if(url==='/__yls/read.js')return script(res,`
    async function inspect(){
      const answers=[]
      const access={'x-yls-access-only':'1'}
      const checks=[['/api/admin/reconciliation',{}],['${timeline}',{}],['${timeline}',access]]
      if(${redstone || batch}){
        const supplier={'x-yls-credit-supplier':'redstone'}
        checks.push(['${timeline}',supplier],['${timeline}',{...supplier,...access}])
      }
      if(${batch}) checks.push(['${batchHistory}',{}],['${batchHistory}',access])
      for(const [path,headers] of checks){
        const read=await fetch(path,{headers,cache:'no-store',redirect:'error',mode:'same-origin'})
        const body=await read.text()
        const safe=read.headers.get('cache-control')==='private, no-store'
        const message=read.status===401?'Authentication required':read.status===403?'Admin access required':null
        const data=read.status===200 && path==='${batchHistory}' ? JSON.parse(body).timeline : null
        const matches=headers['x-yls-access-only']?read.status===204 && body==='':
          read.status===200 && (path==='${batchHistory}' ?
            data?.batch==='SIM-BATCH-01' && data.orders===3 && data.pieces===1420 && data.reservations===1 &&
              Array.isArray(data.events) && data.events.length===7 && data.events.at(-1)?.kind==='confirmation' :
            !headers['x-yls-credit-supplier'] || JSON.parse(body).timeline?.credit==='SIM-C18')
        answers.push(safe && (message?body===JSON.stringify({error:message}):matches)?read.status:'unexpected')
      }
      document.querySelector('#result').textContent='Queue / credit / permission${redstone || batch?' / Redstone / permission':''}${batch?' / batch / permission':''}: '+answers.join(' / ')
    }
    inspect().catch(()=>document.querySelector('#result').textContent='Check failed')
  `)
  if(url==='/__yls/history') return page(res,'<a href="/__yls/menu">Leave history</a><main></main><script src="/__yls/credit.js"></script>',{cache:true})
  if(url==='/__yls/credit.js'){
    bundle??=historyBundle(root,dir,batch?'batch':redstone)
    return script(res,await bundle)
  }
  if(path.startsWith('/__yls/') || (path.startsWith('/api/') && !allowedReads.has(path)))return reject(res)
  if(path===timeline || path===batchHistory || path===dashboard)res.once('finish',()=>{
    if(res.statusCode===204)return
    // Distinguish a request from the restored component from the separate role checks.
    const source=req.headers.referer===origin+'/__yls/history'?'History page':
      req.headers.referer===origin+'/__yls/status'?'Session check':'Dashboard'
    const kind=path===batchHistory?'Batch':req.headers['x-yls-credit-supplier']==='redstone'?'Redstone':'Original'
    console.log(path===dashboard?'Dashboard navigation':source+' '+kind,res.statusCode)
  })
  // Restrict the regular app to loopback. Never synthesize, replace or log a session.
  res.setHeader('Content-Security-Policy',"connect-src 'self' http://localhost:42440 http://127.0.0.1:42440 ws://127.0.0.1:3010; font-src 'self' data:; frame-ancestors 'none'; form-action 'self'")
  return handle(req,res)
}
const server=createServer((req,res)=>serve(req,res).catch(()=>{
  if(!res.headersSent)res.writeHead(500,{'Cache-Control':'no-store'})
  res.end()
  console.error('Fixture check failed')
}))
await new Promise((ok,fail)=>server.once('error',fail).listen(3010,'127.0.0.1',ok))
console.log('Open '+origin+start+'. Prepare disposable values and enter seed plus the browser number. Use stop for cleanup.')
const input=createInterface({input:process.stdin})
const timeout=setTimeout(()=>input.close(),35*60_000)
timeout.unref()
process.on('SIGINT',()=>input.close())
try{
  for await(const line of input){
    if(line.trim()==='stop') break
    if(pending && !bound && line.trim()==='seed '+number){
      for(const kind of roles) emails.push(await accounts.seedBrowser(kind,pending.shift()))
      pending=undefined
      bound=true
      console.log('Three disposable profiles ready. Use regular sign in.')
    }else console.log('No setup action')
  }
}catch{
  console.error('Local fixture setup failed')
  process.exitCode=1
}finally{
  pending=undefined
  bound=false
  server.close()
  server.closeAllConnections()
  await accounts.cleanup()
  await app.close()
  console.log('Stopped local exercise')
  process.exit(process.exitCode??0)
}
