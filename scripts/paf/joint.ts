import { strict as assert } from 'node:assert'
import { randomBytes } from 'node:crypto'
import { PafPostgres } from '../../lib/paf/postgres'
import { PafService } from '../../lib/paf/service'
import { listen, localClient, staffClient } from '../../lib/paf/transport'
import { viewSchema, type StaffAction } from '../../lib/paf/contract'
import { createPafLedger, fictionalYlsJob, YlsPafSimulation } from '../../lib/orders/paf-simulation'
import fixtures from '../../tests/paf/fixtures.json'
import { startCluster } from './cluster'
import { connectDriver } from './driver'

async function exercise(db:PafPostgres,restart:()=>Promise<void>,directory:string){
  const service=new PafService(db)
  const server=await listen(service)
  const {scope,ownerRef,details}=fixtures
  const actor='staff-r'
  const yKeys=server.pair({app:'yls',scope:scope.yls,supplier:scope.supplier})
  const tKeys=server.pair({app:'tessaras',scope:scope.tessaras,supplier:scope.supplier})
  const job=fictionalYlsJob()
  const local=localClient(yKeys)
  const app=new YlsPafSimulation({client:local,ledger:createPafLedger(),current:()=>job})
  const desk=(name=actor)=>staffClient(server.desk,name)
  async function act(ref:string,action:StaffAction){
    const row=(await desk()).rows.find(r=>r.ref===ref)
    assert(row && row.actions.includes(action),'Unavailable action '+action)
    return staffClient(server.desk,actor,{ref,action,revision:row.revision})
  }
  let remote
  try{
    remote=await connectDriver(directory,tKeys)
    const call=remote.call
    const input={ownerRef,details,key:'first'}
    const [a,t]=await Promise.all([app.request(details,'first'),call('request',input)])
    const b=viewSchema.parse(t)
    const status=async()=>viewSchema.parse(await call('status',{ref:b.ref}))
    assert.notEqual(a.ref,b.ref)
    assert.equal((await status()).status,'needs_details')
    assert.equal(await app.submit(),'held')
    await call('status',{ref:a.ref},false)
    await assert.rejects(()=>local.status({ref:b.ref}))
    await call('request',{...input,details:{...details,firstName:'Other'}},false)
    assert.equal(viewSchema.parse(await call('request',input)).ref,b.ref)
    console.log('PASS matching fixtures, parallel intake, no inherited authority, replay and scope isolation')
    await act(a.ref,'link')
    assert.equal((await status()).status,'needs_details')
    await act(b.ref,'link')
    const rows=(await desk()).rows
    const claims=await Promise.allSettled(rows.map((r,i)=>staffClient(server.desk,i?'staff-k':actor,
      {ref:r.ref,revision:r.revision,action:'claim'})))
    assert.equal(claims.filter(r=>r.status==='fulfilled').length,1)
    const current=(await desk()).rows[0]
    assert(current.assignee)
    await staffClient(server.desk,current.assignee,{ref:current.ref,revision:current.revision,action:'begin'})
    await staffClient(server.desk,current.assignee,{ref:current.ref,revision:current.revision+1,action:'uncertain'})
    assert.equal((await status()).status,'review')
    assert(!(await desk()).rows.some(r=>r.actions.includes('claim')))
    await act(b.ref,'resolve')
    const pending=await status()
    assert.equal(pending.status,'pending')
    const attempt={ref:b.ref,ownerRef,key:'verify-1',job:'mail-a',attempt:'try-a',revision:pending.revision}
    await call('verify',attempt,false)
    await act(a.ref,'check')
    await act(a.ref,'approve')
    await call('verify',attempt,false)
    const approved=await status()
    assert.equal(approved.status,'verified')
    assert.equal((await app.status()).status,'verified')
    console.log('PASS one workstation claim, uncertain send, reconciliation, approval and stale denial')
    const verify={...attempt,revision:approved.revision}
    await call('verify',{...verify,ownerRef:'owner-b'},false)
    assert.deepEqual(await call('verify',verify),{decision:'allow',revision:verify.revision})
    await call('verify',verify,false)
    await call('verify',{...verify,key:'again'},false)
    assert.equal(await app.submit(),'simulated')
    assert.equal(await app.submit(),'held')
    assert(!/SIM-|pafId/.test(JSON.stringify(await desk())))
    console.log('PASS YLS simulated handoff, Tessaras decision, binding and single-use checks')
    const before=await db.read()
    service.pause()
    await call('status',{ref:b.ref},false)
    assert.equal(await app.revoke(),'pending')
    await restart()
    await service.reconcile(before.version)
    assert.equal(await app.revoke(),'revoked')
    assert.equal((await status()).status,'verified')
    const revoke={ref:b.ref,key:'revoke-workspace'}
    await act(b.ref,'withdraw')
    assert.equal((await status()).status,'revoked')
    await call('verify',{...verify,key:'fresh',attempt:'try-b'},false)
    for(let i=0;i<2;i++)assert.equal(viewSchema.parse(await call('revoke',revoke)).status,'revoked')
    assert(!/SIM-|Example Orchard/.test((await db.read()).value??''))
    console.log('PASS outage, PG restart, scope-only revocation, withdrawal, purge and retry')
  }finally{
    try{await remote?.close()}finally{await server.close()}
  }
}

async function workflow(db:PafPostgres,directory:string) {
  const service=new PafService(db)
  const server=await listen(service)
  let remote
  try{
    const actor='staff-r'
    const scope=fixtures.scope
    const keys=server.pair({app:'tessaras',scope:scope.tessaras,supplier:scope.supplier})
    remote=await connectDriver(directory,keys)
    assert.equal(await remote.workflow('start'),'requested')
    let queue=await staffClient(server.desk,actor)
    assert.equal(queue.rows.length,1)
    const sequence:StaffAction[]=['link','claim','begin','sent','approve']
    for(const action of sequence){
      const {ref,revision}=queue.rows[0]
      queue=await staffClient(server.desk,actor,{ref,revision,action})
    }
    assert.equal(await remote.workflow('submit'),'simulated')
    service.pause()
    assert.equal(await remote.workflow('revoke'),'pending')
    assert.equal(await remote.workflow('afterRestart'),'held')
    console.log('PASS Tessaras workspace gate, simulated handoff, durable disconnect and offline restart')
  }finally{
    try{await remote?.close()}finally{await server.close()}
  }
}

async function main(){
  const directory=process.argv[2]
  if(!directory || process.env.NODE_ENV==='production')throw Error('Pass the Tessaras test checkout')
  const cluster=await startCluster()
  try{
    const db=new PafPostgres({...cluster,namespace:'joint',secret:randomBytes(32)})
    await exercise(db,cluster.restart,directory)
    await workflow(new PafPostgres({...cluster,namespace:'workspace',secret:randomBytes(32)}),directory)
  }finally{await cluster.stop()}
}

main().catch(error=>{
  console.error('Joint simulation failed',error.name,error.code??'',error.stack?.split('\n').filter((l:string)=>l.includes('scripts')).slice(-4))
  process.exitCode=1
})
