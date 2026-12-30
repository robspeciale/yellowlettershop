// Invoked only by verify-shared-batches.ps1 -Preview. No web routes are installed in YLS.
import { randomBytes, randomInt } from 'node:crypto'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { resolve } from 'node:path'
import { createInterface } from 'node:readline'
import * as bundled from 'next/dist/compiled/webpack/webpack'
import type { webpack } from 'next/dist/compiled/webpack/webpack'
import postcss from 'postcss'
import tailwindcss from 'tailwindcss'
import * as ts from 'typescript'
import config from '../tailwind.config'
import { sharedAction, sharedReceipt, sharedState } from '@/lib/orders/shared-batch-contract'
import { BatchSqlError } from './shared-batch-psql'

const host='127.0.0.1:3010'
const origin='http://'+host
const cookieName='yls_batch_rehearsal'
const lifetime=1800

// Webpack loads this file as a TypeScript loader via the test runner's existing ts-node hook.
// The entry imports only client code. Nothing is written to .next or the project.
export default function transpile(this:{resourcePath:string},source:string) {
  return ts.transpileModule(source,{
    fileName:this.resourcePath,
    compilerOptions:{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.ESNext},
  }).outputText
}

export async function previewAssets() {
  const tools=bundled as unknown as {init:()=>void;webpack:(options:unknown)=>webpack.Compiler}
  tools.init()
  const entry='./scripts/shared-batch-entry.tsx'
  const compiler=tools.webpack({
    mode:'development',devtool:false,cache:false,entry:resolve(entry),
    output:{filename:'planner.js'},
    resolve:{extensions:['.tsx','.ts','.js','.mjs','.json'],alias:{'@':process.cwd()}},
    module:{rules:[{test:/\.tsx?$/,exclude:/node_modules/,use:[{loader:__filename}]}]},
  })
  let js=''
  compiler.hooks.shouldEmit.tap('LocalStaffPreview',(compilation:webpack.Compilation)=>{
    if (!compilation.errors.length) js=compilation.getAsset('planner.js').source.source().toString()
    return false
  })
  await new Promise<void>((ok,fail)=>compiler.run((error:Error|null,stats:webpack.Stats)=>{
    compiler.close((closing:Error|null)=>{
      if (error || closing || !js || stats?.hasErrors()) {
        fail(error ?? closing ?? Error(stats?.toString({all:false,errors:true}) || 'Planner could not be bundled'))
      } else ok()
    })
  }))
  const content=[entry,'./scripts/shared-batch-preview.ts',
    './components/admin/reconciliation/shared-reservations.tsx','./components/ui/{button,input}.tsx']
  const from=resolve('app/globals.css')
  const {css}=await postcss([tailwindcss({...config,content})]).process(await readFile(from,'utf8'),{from})
  return {js,css}
}

function page(body:string) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1"><title>YLS staff rehearsal</title>
    <link rel="icon" href="data:,"><link rel="stylesheet" href="/planner.css"></head><body>${body}</body></html>`
}

function access(code?:number) {
  return page(`<main class="mx-auto max-w-lg space-y-4 p-6">
    <h1 class="text-xl font-semibold">YLS staff rehearsal</h1>
    <p>Disposable local database with fictional orders only.</p>
    ${code ? `<p>In the preview terminal, enter <strong class="font-mono">pair ${code}</strong> within five minutes.</p>
      <a class="block font-semibold underline" href="/">Open planner</a>` : ''}
    <form method="post" action="/pair"><button type="submit" class="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">Request staff access</button></form>
  </main>`)
}

async function body(request:IncomingMessage) {
  let text=''
  request.setEncoding('utf8')
  for await (const chunk of request) {
    text+=chunk
    if (text.length>4096) return null
  }
  try {return sharedAction.safeParse(JSON.parse(text)).data ?? null}
  catch {return null}
}

async function preview(container:string) {
  if (process.env.NODE_ENV!=='test' || !/^yls-batch-[a-f0-9]{16}$/.test(container)) throw Error('Not disposable')
  const {js,css}=await previewAssets()
  const {openRehearsal}=await import('./shared-batch-setup')
  const db=await openRehearsal(container)
  let pending:{code:number;token:string;until:number}|undefined
  let session:{token:string;until:number}|undefined
  const commands=createInterface({input:process.stdin,terminal:false})
  const server=createServer({requestTimeout:5000,headersTimeout:5000},(req,res)=>{
    void route(req,res).catch(error=>{
      const code=error instanceof BatchSqlError?error.code:''
      const status=code==='42501'?403:code==='YB409'||code==='YB404'?409:503
      if (!res.headersSent) deny(res,status)
      else res.destroy()
    })
  })
  function deny(res:ServerResponse,status:number) {
    res.writeHead(status,{'Content-Type':'application/json'}).end('{"error":"Staff review required."}')
  }
  async function route(req:IncomingMessage,res:ServerResponse) {
    res.setHeader('Cache-Control','private, no-store')
    res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'self'; script-src 'self'; connect-src 'self'; frame-src 'self'; frame-ancestors 'self'; form-action 'self'; base-uri 'none'; img-src data:")
    // Preserve Origin on the same-origin pairing and sign-out forms.
    res.setHeader('Referrer-Policy','same-origin')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Cross-Origin-Resource-Policy','same-origin')
    const {url,method,headers}=req
    if (headers.host!==host || req.socket.remoteAddress!=='127.0.0.1' ||
        (headers.origin && headers.origin!==origin) || (method==='POST' && headers.origin!==origin) ||
        !['none','same-origin'].includes(headers['sec-fetch-site'] ?? 'none')) return deny(res,403)
    const get=method==='GET'
    const send=(mime:string,content:string)=>{res.writeHead(200,{'Content-Type':mime+'; charset=utf-8'}).end(content)}
    const html=(value:string)=>send('text/html',value)
    const cookie=(value:string)=>res.setHeader('Set-Cookie',cookieName+'='+value+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+(value?lifetime:0))
    const authorized=()=>session && session.until>Date.now() && headers.cookie?.split(/;\s*/).includes(cookieName+'='+session.token)
    if (get && url==='/planner.css') return send('text/css',css)
    if (method==='POST' && url==='/pair') {
      if (authorized()) return res.writeHead(303,{Location:'/'}).end()
      pending={code:randomInt(100000,1000000),token:randomBytes(32).toString('hex'),until:Date.now()+300_000}
      cookie(pending.token)
      return html(access(pending.code))
    }
    if (get && (url==='/' || url==='/mobile')) {
      if (!authorized()) return html(access())
      if (url==='/mobile') return html(page('<iframe class="mx-auto block h-screen w-[375px] max-w-full" src="/" title="Mobile planner"></iframe>'))
      return html(page('<div id="planner"></div><script src="/planner.js"></script>'))
    }
    if (!authorized()) return deny(res,403)
    if (method==='POST' && url==='/sign-out') {
      session=pending=undefined
      cookie('')
      return res.writeHead(303,{Location:'/'}).end()
    }
    if (get && url==='/planner.js') return send('text/javascript',js)
    if (get && url==='/exercise/state') {
      const result=sharedState.parse(await db.read())
      return authorized()?send('application/json',JSON.stringify(result)):deny(res,403)
    }
    if (method==='POST' && url==='/exercise/action') {
      if (headers['content-type']!=='application/json') return deny(res,415)
      const lookup=headers['x-recover-only']
      if (lookup!==undefined && lookup!=='1') return deny(res,400)
      const command=await body(req)
      if (!command) return deny(res,400)
      if (!authorized()) return deny(res,403)
      const receipt=sharedReceipt.parse(await db.act(command,lookup==='1'))
      return authorized()?send('application/json',JSON.stringify(receipt)):deny(res,403)
    }
    deny(res,404)
  }

  try {
    server.listen(3010,'127.0.0.1')
    await once(server,'listening')
    console.log('Staff rehearsal at '+origin+'/ and /mobile. Enter pair <code>, revoke or stop.')
    for await (const line of commands) {
      const action=line.trim()
      if (action==='stop') break
      if (action==='revoke') {
        session=pending=undefined
        await db.setAccess(false)
        console.log('Staff access revoked.')
      } else if (pending && pending.until>Date.now() && action==='pair '+pending.code) {
        const candidate=pending
        await db.setAccess(true)
        if (pending!==candidate) continue
        session={token:candidate.token,until:Date.now()+lifetime*1000}
        pending=undefined
        console.log('Staff access granted for this rehearsal. Click Open planner.')
      } else console.log('Request a fresh code, enter revoke, or enter stop.')
    }
  } finally {
    session=pending=undefined
    commands.close()
    server.close()
    server.closeAllConnections()
    await db.close()
  }
}

if (require.main===module) void preview(process.argv[2]).catch(()=>{
  console.error('The local staff preview stopped. Check the disposable setup and port 3010.')
  process.exitCode=1
})
