import { strict as assert } from 'node:assert'
import { fork, type ForkOptions } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { checkPeerRoot, peerProject, peerStage } from './rollover-tessaras'
import type { BatchStage, ConfirmationStage } from '../tests/orders/smart-reservation'

export type Stage = 'december'|'january'|'replay'|'credit'|'credit-replay'
type RedstoneStage = 'redstone-close'|'redstone-replay'|'redstone-read'|'redstone-deliver'|'redstone-invoice'
type AppStage = Stage|RedstoneStage|BatchStage|ConfirmationStage
type Application = 'yls'|'tessaras'
type Report = {pid:number;result:unknown}
const project = resolve(__dirname,'..')
const host = '127.0.0.1'
const path = '/api/reconciliation'
const savedWithoutReply=86

function isRedstone(stage:string):stage is RedstoneStage {
  return stage==='redstone-close' || stage==='redstone-replay' || stage==='redstone-read' ||
    stage==='redstone-deliver' || stage==='redstone-invoice'
}

function isConfirmation(stage:string):stage is ConfirmationStage {
  return stage==='batch-interrupt' || stage==='batch-recover' || stage==='batch-save'
}

function isBatch(stage:string):stage is BatchStage|ConfirmationStage {
  return stage==='batch-a' || stage==='batch-b' || stage==='batch-replay' || isConfirmation(stage)
}

function check(root:string,stage:string,application:Application):asserts stage is AppStage {
  assert.equal(process.env.NODE_ENV,'test')
  if (isRedstone(stage) || isBatch(stage)) {
    assert.equal(application,'yls')
    assert.equal(resolve(root),root)
    assert.equal(dirname(root),resolve(tmpdir()))
    assert.match(basename(root),isBatch(stage)?/^yls-batch-[a-f0-9]{24}$/:/^yls-redstone-[a-f0-9]{24}$/)
    return
  }
  assert(['december','january','replay','credit','credit-replay'].includes(stage))
  if (application==='tessaras') return checkPeerRoot(root)
  assert.equal(application,'yls')
  assert.equal(resolve(root),root)
  assert.equal(dirname(root),resolve(tmpdir()))
  assert.match(basename(root),/^yls-rollover-[a-f0-9]{24}$/)
}

// Each launch has its own project, build cache and environment. Only the test ledger survives.
function options(application:Application):ForkOptions & {windowsHide:true} {
  const cache = application==='yls'?join(project,'.cache'):join(peerProject,'playwright','.cache')
  mkdirSync(cache,{recursive:true})
  const cwd = mkdtempSync(join(cache,application+'-rollover-'))
  const env:NodeJS.ProcessEnv = {
    NODE_ENV:'test', NEXT_TELEMETRY_DISABLED:'1', NEXT_DISABLE_SWC_WASM:'1',
    NPM_CONFIG_OFFLINE:'true', HOME:cwd, USERPROFILE:cwd, APPDATA:cwd, LOCALAPPDATA:cwd,
  }
  for (const key of ['PATH','SystemRoot','ComSpec','PATHEXT','SYSTEMDRIVE','TEMP','TMP','WINDIR','TMPDIR']) {
    if (process.env[key]) env[key]=process.env[key]
  }
  mkdirSync(join(cwd,'pages','api'),{recursive:true})
  writeFileSync(join(cwd,'next.config.mjs'),'export default { devIndicators:false }')
  // The request-local function runs the real review service in Node test mode. No Next
  // bundler replacement of NODE_ENV and no test route in the application source tree.
  writeFileSync(join(cwd,'pages','api','reconciliation.js'),`
    export default async function review(req,res) {
      res.setHeader('Cache-Control','no-store')
      const review=await req.runReview()
      res.status(review.hold?409:200).json({pid:process.pid,...review})
    }
  `)
  return {cwd,env,windowsHide:true,stdio:['ignore','ignore','ignore','ipc'],
    execArgv:['-r',join(project,'tests','setup','register.js')]}
}

export function runApp(root:string, stage:AppStage,application:Application='yls'):Promise<Report> {
  check(root,stage,application)
  return new Promise((resolveReport,reject)=>{
    const child = fork(__filename,['--rollover',root,stage,application],options(application))
    let report:Report|undefined
    let failure = 'application start'
    const timeout = setTimeout(()=>{
      failure = 'timeout during '+failure
      child.kill()
    },240000)
    child.on('message',(data:Report|string)=>{
      if (typeof data==='string') failure=data
      else if (data.pid===child.pid && data.result!==undefined) report=data
    })
    child.once('error',error=>{ failure=error.message })
    // A result alone cannot establish a restart. Wait until the actual child exits.
    child.once('close',code=>{
      clearTimeout(timeout)
      if (stage==='batch-interrupt' && code===savedWithoutReply && child.pid && !report &&
          failure==='statement review') resolveReport({pid:child.pid,result:null})
      else if (stage!=='batch-interrupt' && code===0 && report) resolveReport(report)
      else reject(Error(application+' '+stage+' failed at '+failure))
    })
  })
}

async function localStage(root:string,stage:AppStage) {
  if (isBatch(stage)) {
    const {exerciseBatch,exerciseConfirmation}=await import('../tests/orders/smart-reservation-app')
    if(isConfirmation(stage)) return ()=>exerciseConfirmation(root,stage)
    return ()=>exerciseBatch(root,stage)
  }
  if (isRedstone(stage)) {
    const {exerciseRedstone,RedstoneCreditReviewRequired}=await import('../tests/reconciliation/redstone-credit')
    return ()=>{
      try {return exerciseRedstone(root,stage)}
      catch (error) {
        if (!(error instanceof RedstoneCreditReviewRequired)) throw error
        return {code:error.code}
      }
    }
  }
  if (stage==='credit' || stage==='credit-replay') {
    const {exerciseSupplierCredit}=await import('../tests/reconciliation/supplier-credit-review')
    return ()=>exerciseSupplierCredit(root,stage)
  }
  const {runStage}=await import('../tests/reconciliation/rollover-review')
  return ()=>runStage(root,stage)
}

async function serve(root:string,stage:string,application:Application) {
  check(root,stage,application)
  assert(process.send && process.connected)
  const server = createServer()
  server.listen(0,host)
  await once(server,'listening')
  const address = server.address()
  assert(address && typeof address==='object' && address.address===host)
  const origin = 'http://'+host+':'+address.port
  const url = origin+path
  // Prevent the development server's optional package registry check in this isolated child.
  const localFetch = globalThis.fetch
  globalThis.fetch = async (input,init)=>{
    const target = input instanceof Request ? input.url : String(input)
    if (target!==url) throw Error('Offline test application')
    return localFetch(input,{...init,redirect:'error'})
  }
  const peer=application==='tessaras'
  const target=peer?peerProject:project
  const {default:next}=await import(join(target,'node_modules/next'))
  const runReview=peer && !isRedstone(stage) && !isBatch(stage) ? await peerStage(root,stage) : await localStage(root,stage)
  const app = next({dev:true,dir:process.cwd(),hostname:host,port:address.port,quiet:true,...(peer?{webpack:true}:{})})
  const key = randomUUID()
  let result:unknown
  let held=false
  let used=false
  try {
    process.send('Next.js preparation')
    await app.prepare()
    const handle = app.getRequestHandler()
    server.on('request',(req,res)=>{
      if (used || req.method!=='POST' || req.url!==path || req.headers.host!==host+':'+address.port ||
          req.headers['x-rehearsal']!==key) {
        res.writeHead(404).end()
        return
      }
      used=true
      Object.assign(req,{runReview:async ()=>{
        process.send?.('statement review')
        try {
          result=await runReview()
        } catch (error) {
          if(isBatch(stage)) {
            const {BatchReviewRequired}=await import('../tests/orders/smart-reservation')
            if(!(error instanceof BatchReviewRequired)) throw error
            held=true
            result={code:error.code,reason:error.reason,staffReviewRequired:true}
            return {stage,hold:result}
          }
          // Only a specific staff hold is evidence of detection. An unrelated
          // exception or failed Next.js request must still fail the rehearsal.
          if ((stage!=='credit' && stage!=='credit-replay') || !(error instanceof Error) ||
              !('code' in error) || error.code!=='SUPPLIER_CREDIT_REVIEW_REQUIRED') throw error
          result={code:error.code}
        }
        if(stage==='batch-interrupt') {
          // Stop the disposable child only after the checkpoint is committed
          // and before Next can send even the response headers.
          assert.equal(result,'reserved')
          assert(!res.headersSent && !res.writableEnded && !res.destroyed)
          process.exit(savedWithoutReply)
        }
        return isConfirmation(stage) ? {stage,confirmation:result} : {stage}
      }})
      void handle(req,res).catch((error:Error)=>res.destroy(error))
    })
    process.send('Next.js request')
    const response = await localFetch(url,{method:'POST',headers:{'x-rehearsal':key},
      redirect:'error',signal:AbortSignal.timeout(120000)})
    assert.equal(response.status,held?409:200)
    const body=await response.json()
    if(held) {
      assert.deepEqual(body,{pid:process.pid,stage,hold:result})
      result=body.hold
    } else if(isConfirmation(stage)) {
      assert.deepEqual(body,{pid:process.pid,stage,confirmation:result})
      result=body.confirmation
    } else assert.deepEqual(body,{pid:process.pid,stage})
    assert(used && result!==undefined)
  } finally {
    process.send('server shutdown')
    const closed = once(server,'close')
    server.close()
    server.closeAllConnections()
    await closed
    await app.close()
  }
  process.send({pid:process.pid,result},(error:Error|null)=>process.exit(error?1:0))
}

if (require.main===module && process.argv[2]==='--rollover') {
  process.once('disconnect',()=>process.exit(1))
  const target=process.argv[5]
  assert(target==='yls'||target==='tessaras')
  void serve(process.argv[3],process.argv[4],target).catch(error=>{
    const message = error instanceof Error ? error.message.slice(0,180) : 'unknown failure'
    if (process.send && process.connected) process.send(message,()=>process.exit(1))
    else process.exit(1)
  })
}
