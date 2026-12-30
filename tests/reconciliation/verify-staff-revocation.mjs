// Standalone loopback test. No test endpoints or account operations in the actual YLS app.
import { randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { createInterface } from 'node:readline'
import { mkdir,writeFile } from 'node:fs/promises'
import { dirname,join,resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { localAccounts } from './staff-session.mjs'
import { historyBundle, observeSource, page } from './history-page.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)),'../..')
const redstoneHistory = process.argv.length===5 && process.argv[4]==='--redstone'
const batchExercise = process.argv.length===5 && process.argv[4]==='--batch'
const switchTest = (process.argv.length===4 || redstoneHistory || batchExercise) && process.argv[3]==='--switch'
if (process.cwd()!==root || (!switchTest && process.argv.length!==3) || process.argv[2]!=='--local' ||
    process.env.NODE_ENV==='production') throw Error('Run from YLS with --local only.')
const accounts = localAccounts()
const dir = join(root,'.cache','yls-revocation-check')
const dashboard = '/dashboard/admin/reconciliation'
const api = '/api/admin/reconciliation'
const timeline = api+'/credit-recovery'
const batchHistory = api+'/batch-recovery'
const batchingAccess = api+'/postage'
const host = '127.0.0.1:3010'
const origin = 'http://'+host
const system = new Set(['PATH','SYSTEMROOT','COMSPEC','TEMP','TMP','TMPDIR','WINDIR','USERPROFILE',
  'LOCALAPPDATA','APPDATA','HOME','PATHEXT','SYSTEMDRIVE','PROCESSOR_ARCHITECTURE','NUMBER_OF_PROCESSORS'])
for (const key of Object.keys(process.env)) if (!system.has(key.toUpperCase())) delete process.env[key]
process.env.NODE_ENV = 'development'
process.env.NEXT_TELEMETRY_DISABLED = '1'
accounts.configure()

// Mount the real page, real administrator check and both real GET handlers.
// Display only aggregate browser timing for the unattended interval.
const files = {
  'next.config.mjs':`export default {
    devIndicators:false, experimental:{externalDir:true},
    webpack(config){config.resolve.alias['@']=${JSON.stringify(root)};return config}
  }`,
  'postcss.config.mjs':`export default {plugins:{tailwindcss:{config:${JSON.stringify(join(dir,'tailwind.config.cjs'))}}}}`,
  'tailwind.config.cjs':`const load=require('tailwindcss/loadConfig')
    module.exports={...load(${JSON.stringify(join(root,'tailwind.config.ts'))}),
      content:[${JSON.stringify(join(root,'components').replaceAll('\\','/')+'/**/*.{ts,tsx}')}]}`,
  'app/layout.jsx':`import '@/app/globals.css'
    export default function Layout({children}){
      return <html lang="en"><body><main className="mx-auto max-w-7xl p-4 md:p-8">{children}</main></body></html>
    }`,
  'app/observe.jsx':observeSource,
}
files['app'+dashboard+'/page.jsx']=`import Page from '@/app/dashboard/admin/reconciliation/page'
  ${switchTest ? "import AdminGuard from '@/app/dashboard/admin/layout'" : ''}
  import Observe from '../../../observe'
  export default async function Screen(){
    const screen=<><a href="/staff-between">Leave dashboard</a>
      <Observe/><div data-exercise=""><Page/></div></>
    return ${switchTest ? '<AdminGuard>{screen}</AdminGuard>' : 'screen'}
  }`
for (const route of [api,timeline,batchHistory,batchingAccess]) files['app'+route+'/route.js']=`
  export const dynamic='force-dynamic'
  export {GET} from '@/app${route}/route'`
for (const [name,body] of Object.entries(files)) {
  const file = join(dir,name)
  await mkdir(dirname(file),{recursive:true})
  await writeFile(file,body)
}
process.chdir(dir)
const {default:next} = await import('next')
const app = next({dev:true,dir,hostname:'127.0.0.1',port:3010})
await app.prepare()
const handle = app.getRequestHandler()

// One disposable browser session. Its opaque cookie never leaves loopback.
// The standard Supabase SSR cookie jar is kept server-side to avoid overwriting
// another developer session on the same host. No role is taken from the browser.
const token = ()=>randomBytes(32).toString('hex')
const name = 'yls-check-'+token().slice(0,12)
const binding = token()
const challenge = String(Math.floor(Math.random()*900000)+100000)
let paired=false,opened=false,run=0,signingOut=false,historyScript
let signedOut=false,switched=false
const reads=new Set()
async function verifyDenied(status) {
  const access={'x-yls-access-only':'1'}
  const redstone={'x-yls-credit-supplier':'redstone'}
  const expected=JSON.stringify({error:status===401?'Authentication required':'Admin access required'})
  for(const [path,extra] of [[api,{}],[timeline,{}],[timeline,access],[timeline,redstone],[timeline,{...redstone,...access}],
    [batchHistory,{}],[batchHistory,access]]){
    const read=await fetch(origin+path,{headers:{cookie:name+'='+binding,...extra},redirect:'error'})
    if(read.status!==status || read.headers.get('cache-control')!=='private, no-store' ||
       (await read.text())!==expected){
      throw Error('Expected a private staff-only denial')
    }
  }
  console.log('Verified queue, both credits, batch history and access-only reads denied '+status+' without history')
}
async function verifyUser() {
  await accounts.verifySwitch()
  await verifyDenied(403)
}
const server=createServer(async(req,res)=>{
  const path=req.url.split('?')[0]
  const deny=()=>res.writeHead(403,{'Cache-Control':'no-store'}).end()
  if(req.headers.host!==host || req.headers.authorization) return deny()
  const bound=(req.headers.cookie ?? '').split(/; */).includes(name+'='+binding)
  // The only browser mutation in the runner ends its own disposable sign-in.
  if(req.method==='POST' && req.url==='/staff-sign-out/'+run){
    if(!paired || !bound || signingOut || switched || !accounts.cookies() || req.headers.origin!==origin ||
       req.headers['sec-fetch-site']!=='same-origin' || req.headers['sec-fetch-dest']!=='document') return deny()
    signingOut=true
    try {
      await accounts.signOut()
      await verifyDenied(401)
      signedOut=true
      console.log('Signed-out history reads denied')
      return page(res,'<h1>Signed out</h1><p>Recovery history access denied.</p>')
    } catch {
      console.error('Local sign-out verification failed')
      return res.writeHead(500,{'Cache-Control':'no-store'}).end()
    } finally {signingOut=false}
  }
  if(req.method!=='GET')return deny()
  // A browser extension can initiate the first navigation from another origin.
  // Only a static link is public. Pairing and dashboard reads keep the original guards.
  if(req.url==='/staff-start' && req.headers['sec-fetch-dest']==='document'){
    res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store',
      'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'"})
    return res.end('<a href="/staff-check">Start local staff check</a>')
  }
  if(!['same-origin','none'].includes(req.headers['sec-fetch-site'] ?? 'none') ||
     (req.headers.origin && req.headers.origin!==origin)) return deny()
  if(path==='/staff-check'){
    if(opened && !bound) return deny()
    opened=true
    res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store',
      'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'",
      ...(!bound && {'Set-Cookie':name+'='+binding+'; HttpOnly; Path=/; Max-Age=1800; SameSite=Strict'})})
    return res.end('<h1>Local YLS staff exercise</h1><p>Browser '+challenge+'</p><a href="'+dashboard+'">Open reconciliation</a> <a href="/staff-between">History exercise</a> '+
      '<a href="/staff-layout/1280">Desktop 1280</a> <a href="/staff-layout/390">Mobile 390</a>')
  }
  if(bound && paired && req.headers['sec-fetch-dest']==='document' &&
     (req.url==='/staff-layout/390' || req.url==='/staff-layout/1280')){
    const [width,height]=req.url==='/staff-layout/390'?[390,844]:[1280,900]
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store',
      'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; frame-src 'self'"})
    return res.end('<!doctype html><title>Local dashboard layout</title><iframe title="YLS dashboard" src="'+
      dashboard+'" width="'+width+'" height="'+height+'"></iframe>')
  }
  if(switchTest && bound && paired && req.url==='/dashboard?error=unauthorized'){
    return page(res,'<h1>Staff access denied</h1><p>Local redirect destination.</p>')
  }
  if(bound && paired && req.url==='/staff-between'){
    return page(res,'<h1>Local navigation</h1><a href="'+dashboard+'">Open reconciliation</a> '+
      '<a href="/staff-history">'+(batchExercise?'Open batch history':redstoneHistory?'Open Redstone history':'Open credit history')+'</a>'+
      (switched ? '<p>Signed in as non-staff</p>' :
      '<form action="/staff-sign-out/'+run+'" method="post"><button>Sign out</button></form>'))
  }
  if(bound && paired && req.url==='/staff-history'){
    return page(res,'<a href="/staff-between">Leave history</a><main></main><script src="/history-client.js"></script>',{cache:true})
  }
  if(bound && paired && req.url==='/history-client.js'){
    try {
      historyScript ??= historyBundle(root,dir,batchExercise?'batch':redstoneHistory)
      const script=await historyScript
      res.writeHead(200,{'Content-Type':'application/javascript','Cache-Control':'private, no-cache'})
      return res.end(script)
    } catch (error) {
      historyScript=undefined
      console.error('History build failed',error.message.slice(0,140))
      return res.writeHead(500).end()
    }
  }
  const asset=path.startsWith('/_next/') || path==='/favicon.ico'
  // Batching uses only an empty permission response. Never serve a postage file.
  if(path===batchingAccess && req.headers['x-yls-access-only']!=='1')return deny()
  if(!asset && ![api,timeline,batchHistory,dashboard,batchingAccess].includes(path))return deny()
  if(!asset && (!bound || !paired) && path!==timeline) return deny()
  req.headers.cookie = bound && paired ? accounts.cookies() : ''
  if(switchTest && path===dashboard) res.once('finish',()=>console.log('Dashboard '+res.statusCode))
  if(path===timeline || path===batchHistory){
    const supplier=path===batchHistory?'Batch':req.headers['x-yls-credit-supplier']==='redstone'?'Redstone':'Original'
    const kind=req.headers['x-yls-access-only']==='1'?'access':'history'
    const source=req.headers['sec-fetch-dest']==='empty'?'Browser':'Request'
    res.once('finish',()=>{
      const key=source+' '+supplier+' '+kind+' '+res.statusCode
      // Each restore needs its own server evidence. Only suppress repeated permission polls.
      if(!reads.has(key) || (source==='Browser' && kind==='history'))console.log(key+' at '+Date.now())
      reads.add(key)
    })
  }
  if(path==='/favicon.ico')return res.writeHead(204).end()
  try {await handle(req,res)} catch {if(!res.headersSent)res.writeHead(500);res.end()}
})
await new Promise((ok,fail)=>server.once('error',fail).listen(3010,'127.0.0.1',ok))
console.log('Open '+origin+'/staff-start. Use admin or super_admin followed by the browser number, then revoke, signout, clear or stop.')
const input=createInterface({input:process.stdin})
let closing=false
async function close(){
  if(closing)return
  closing=true
  paired=false
  server.close()
  server.closeAllConnections()
  await accounts.cleanup()
  await app.close()
  process.exit(process.exitCode || 0)
}
const timer=setTimeout(()=>input.close(),25*60_000)
timer.unref()
process.on('SIGINT',()=>input.close())
try {
  for await(const line of input){
    const cmd=line.trim()
    if(signingOut){console.log('Sign-out in progress');continue}
    if(cmd==='stop')break
    if(cmd==='clear'){paired=false;signedOut=false;switched=false;await accounts.cleanup();continue}
    if(cmd==='verify' && switched){await verifyUser();continue}
    // Test a server-side logout while the dashboard stays foregrounded.
    if(cmd==='signout' && paired && !signedOut && !switched){
      signingOut=true
      try {
        await accounts.signOut()
        signedOut=true
        await verifyDenied(401)
      } finally {signingOut=false}
      continue
    }
    if(cmd==='revoke' && paired && !signedOut && !switched){
      await accounts.revoke()
      await verifyDenied(403)
      console.log('Separate signed-in request denied without history')
      continue
    }
    const [kind,number]=cmd.split(' ')
    if(switchTest && paired && signedOut && !switched && kind==='user' && number===challenge){
      run++
      switched=true
      await accounts.signIn('user')
      await verifyUser()
      continue
    }
    if(opened && !paired && ['admin','super_admin'].includes(kind) && number===challenge){
      await accounts.signIn(kind)
      run++
      paired=true
      reads.clear()
      continue
    }
    console.log('Unrecognized test command')
  }
} catch (error) {
  console.error('Exercise stopped:',error.message.slice(0,70))
  process.exitCode=1
} finally {await close()}
