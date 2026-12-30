import { strict as assert } from 'node:assert'
import { execFileSync, spawn } from 'node:child_process'
import { createHash, generateKeyPairSync, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import {
  copyFileSync, cpSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { createInterface } from 'node:readline'
import { afterEach, beforeEach, describe, it } from 'mocha'
import { z } from 'zod'
import { readPafLedger } from '@/lib/orders/paf-ledger'
import { coldAuthority } from '@/lib/orders/transfer-disaster'
import { issueReconciledRelease, issueRelease, setEnvironment } from './transfer-approval-fixture'
import { epoch, statementFixture } from './validation-fixture'

const count = z.number().int().nonnegative()
const ready = z.object({
  ok:z.literal(true),publicKey:z.string(),challenge:z.string().uuid(),counts:z.object({
    reservations:count,processingClaims:count,downloadClaims:count,settlements:count,
  }).strict(),
}).strict()
const acknowledged = z.object({ok:z.literal(true),response:z.object({
  payload:z.object({state:z.literal('cancelled')}),
})})
const zero = {reservations:0,processingClaims:0,downloadClaims:0,settlements:0}
function mapping() {
  const t = statementFixture(10)
  const {team,owner,draft,link,revision,mailAt,rows} = t.context
  const context = {link,team,owner,draft,revision,mailAt,
    selection:rows.map(({ref,revision})=>({ref,revision})),fresh:rows.map(row=>row.ref)}
  return {...t,context}
}

describe('YLS disaster recovery for linked validation',function(){
  let parent:string
  let root:string
  let original:NodeJS.ProcessEnv
  beforeEach(()=>{
    original={...process.env}
    parent=realpathSync(tmpdir())
    root=mkdtempSync(join(parent,'yls-dr-'))
    setEnvironment({...original,TMP:root,TEMP:root,TMPDIR:root,NODE_ENV:'test'})
  })
  function discard(path:string) {
    assert.equal(realpathSync(path),path)
    assert.equal(dirname(path),parent)
    assert.match(basename(path),/^yls-dr-[a-zA-Z0-9]{6}$/)
    rmSync(path,{recursive:true,maxRetries:3})
  }
  afterEach(()=>{
    setEnvironment(original)
    discard(root)
  })

  function relocate(ledger:string,signer:string) {
    const old=root
    const witness=join(old,'witness',ledger)
    const filename=readdirSync(witness).sort().at(-1)
    assert(filename)
    const head=createHash('sha256').update(readFileSync(join(witness,filename))).digest('hex')
    root=mkdtempSync(join(parent,'yls-dr-'))
    try {
      for(const name of [ledger,ledger+'.checkpoints','keys','witness']){
        cpSync(join(old,name),join(root,name),{recursive:true,force:false,errorOnExist:true})
      }
    } finally {
      discard(old)
    }
    setEnvironment({...process.env,TEMP:root,TMP:root,TMPDIR:root})
    return {source:basename(old),signer,head}
  }

  function setup() {
    const t = mapping()
    const start = coldAuthority('create',t.context,t.publicKey)
    const resume = ()=>coldAuthority('resume',t.context,t.publicKey)
    const read = ()=>readPafLedger(start.ledger,[t.context.team,'supplier-a',t.context.owner])
    const signPath = join(root,'keys','signer.p8')
    const anchor = join(root,'witness',basename(start.ledger))
    return {t,start,resume,read,signPath,anchor}
  }

  it('does not initialize any directory or signer when the original recovery root is missing',()=>{
    const t=mapping()
    assert.throws(()=>coldAuthority('resume',t.context,t.publicKey))
    assert.deepEqual(readdirSync(root),[])
    setEnvironment({...process.env,NODE_ENV:'production'})
    assert.throws(()=>coldAuthority('create',t.context,t.publicKey))
    assert.deepEqual(readdirSync(root),[])
  })

  it('recovers the original public identity and no new approval with an unchanged mapping',()=>{
    const f=setup()
    const resumed=f.resume()
    assert(resumed.publicKey.equals(f.start.publicKey))
    assert.equal(resumed.guid,f.start.guid)
    assert.equal(resumed.ledger,f.start.ledger)
    assert.equal(resumed.inspect(),undefined)
    assert.equal(f.read().billing.summary().reservations,0)
    const unsealed=f.start.privateKey.export({type:'pkcs8',format:'der'})
    assert(!readFileSync(f.signPath).includes(unsealed))
    assert(!readFileSync(join(root,'witness','authority.json'),'utf8').includes(f.t.context.owner))
  })

  for(const name of ['keys/signer.p8','witness/wrap.key','witness/authority.json']){
    it('holds a missing or damaged '+name+' until the exact original is restored',()=>{
      const f=setup()
      const path=join(root,name)
      const saved=join(root,'original')
      renameSync(path,saved)
      assert.throws(f.resume)
      assert.throws(f.start.inspect)
      assert.throws(()=>coldAuthority('create',f.t.context,f.t.publicKey))
      writeFileSync(path,'invalid',{flag:'wx'})
      assert.throws(f.resume)
      copyFileSync(saved,path)
      assert(f.resume().publicKey.equals(f.start.publicKey))
    })
  }

  it('denies a substituted signing key even when encrypted by the same wrapping key',()=>{
    const f=setup()
    const foreign=generateKeyPairSync('ed25519')
    writeFileSync(f.signPath,foreign.privateKey.export({
      type:'pkcs8',format:'der',cipher:'aes-256-cbc',passphrase:readFileSync(join(root,'witness','wrap.key')),
    }))
    assert.throws(f.resume)
    assert.throws(f.start.inspect)
  })

  it('holds a lost transfer reference during operation and on restart',()=>{
    const f=setup()
    const id=randomUUID()
    f.start.retain(id)
    f.read().append({type:'disconnect',key:randomUUID()})
    assert.equal(f.resume().inspect(),id)
    const marker=join(root,'witness','transfer.json')
    const saved=join(root,'saved')
    renameSync(marker,saved)
    assert.throws(f.start.inspect)
    assert.throws(()=>f.start.retain(randomUUID()))
    assert.throws(f.resume)
    renameSync(saved,marker)
    assert.equal(f.resume().inspect(),id)
  })

  it('rejects changed peer keys, owners, revisions, mapping or uncovered subsets',()=>{
    const f=setup()
    const {context,publicKey} = f.t
    assert.throws(()=>coldAuthority('resume',context,generateKeyPairSync('ed25519').publicKey))
    for(const change of [{team:'other'},{owner:'another'},{revision:2},{draft:'draft-b'},
      {mailAt:context.mailAt+1},{selection:context.selection.slice(1)},{fresh:context.fresh.slice(1)}]){
      assert.throws(()=>coldAuthority('resume',{...context,...change},publicKey))
    }
    assert(f.resume().publicKey.equals(f.start.publicKey))
  })

  it('rejects an older ledger with matching checkpoints, including an already open writer',()=>{
    const f=setup()
    const {ledger}=f.start
    const entry={type:'disconnect' as const,key:randomUUID()}
    f.read().append(entry)
    const writer=f.read()
    const name='00000001.json'
    const folders=[ledger,ledger+'.checkpoints']
    const saved=folders.map((folder,i)=>{
      const original=join(folder,name)
      const backup=join(root,'old'+i)
      renameSync(original,backup)
      return {original,backup}
    })
    assert.throws(f.read)
    assert.throws(()=>writer.append({type:'ack',key:entry.key}))
    assert.equal(readdirSync(f.anchor).length,2)
    for(const {original,backup} of saved)renameSync(backup,original)
    assert.equal(f.read().denyKey,entry.key)
    f.read().append({type:'ack',key:entry.key})
    assert(f.read().acknowledged)
  })

  it('holds a corrupt intermediate checkpoint even when the last checkpoint appears current',()=>{
    const f=setup()
    const key=randomUUID()
    f.read().append({type:'disconnect',key})
    f.read().append({type:'ack',key})
    const name=join(f.start.ledger+'.checkpoints','00000001.json')
    writeFileSync(name,'{}')
    assert.throws(f.read)
  })

  for (const fault of ['missing','ahead','changed']){
    it('fails closed when the independent witness is '+fault,()=>{
      const f=setup()
      if(fault==='missing')renameSync(f.anchor,join(root,'unavailable'))
      if(fault==='ahead')copyFileSync(join(f.anchor,'00000000.json'),join(f.anchor,'00000001.json'))
      if(fault==='changed')writeFileSync(join(f.anchor,'00000000.json'),'{}')
      assert.throws(f.read)
      assert.deepEqual(readdirSync(f.start.ledger),[])
    })
  }

  it('holds a moved installation with the same machine name even when all recovery inputs are omitted',()=>{
    const f=setup()
    const other=mkdtempSync(join(parent,'yls-dr-'))
    const copy=join(other,basename(root))
    const previous={...process.env}
    try {
      cpSync(root,copy,{recursive:true,force:false,errorOnExist:true})
      setEnvironment({...previous,TEMP:copy,TMP:copy,TMPDIR:copy})
      assert.throws(f.resume)
      assert.throws(()=>coldAuthority('create',f.t.context,f.t.publicKey))
    } finally {
      setEnvironment(previous)
      discard(other)
    }
    assert.equal(f.resume().guid,f.start.guid)
  })

  it('rejects startup in ordinary modes with even one release setting',()=>{
    const t=mapping()
    for(const name of ['MACHINE_RELEASE_DIR','MACHINE_RELEASE_HASH','MACHINE_REVIEW_KEY','MACHINE_RELEASE_OTHER',
      'MACHINE_RECONCILIATION_HASH']){
      process.env[name]=''
      assert.throws(()=>coldAuthority('create',t.context,t.publicKey))
      delete process.env[name]
    }
    const f=setup()
    process.env.MACHINE_RELEASE_HASH='0'.repeat(64)
    assert.throws(f.resume)
  })

  function relocated(){
    const {start,t,read}=setup()
    const id=randomUUID()
    const key=randomUUID()
    start.retain(id)
    read().append({type:'disconnect',key})
    const ledger=basename(start.ledger)
    const proof=relocate(ledger,start.publicKey.export({format:'pem',type:'spki'}).toString())
    const recover=(expected:typeof proof=proof)=>coldAuthority('recover',t.context,t.publicKey,expected)
    const readRestored=()=>readPafLedger(join(root,ledger),[t.context.team,'supplier-a',t.context.owner])
    const approve=(subject=proof)=>{
      const approval=issueRelease(root,subject)
      setEnvironment({...process.env,...approval.env})
      return approval
    }
    assert.throws(()=>coldAuthority('resume',t.context,t.publicKey))
    assert.throws(recover)
    const permit=approve()
    return {id,key,proof,ledger,t,recover,readRestored,approve,permit}
  }

  it('requires independent source, signer and exact transaction head on the replacement machine',()=>{
    const f=relocated()
    const {context,publicKey}=f.t
    assert.throws(()=>coldAuthority('resume',context,publicKey))
    assert.throws(()=>coldAuthority('create',context,publicKey))
    assert.throws(()=>coldAuthority('recover',context,publicKey))
    assert.throws(()=>coldAuthority('resume',context,publicKey,f.proof))
    for(const change of [{source:basename(root)},{source:'yls-dr-000000'},{source:'../'+f.proof.source},
      {signer:publicKey.export({format:'pem',type:'spki'}).toString()},{head:'0'.repeat(64)}]){
      assert.throws(()=>f.recover({...f.proof,...change}))
    }
    assert.throws(()=>coldAuthority('recover',{...context,owner:'unrelated'},publicKey,f.proof))
    assert.throws(()=>coldAuthority('recover',context,generateKeyPairSync('ed25519').publicKey,f.proof))
    assert.equal(f.recover().inspect(),f.id)
    assert.throws(f.recover)
    assert.equal(f.readRestored().denyKey,f.key)
  })

  it('revocation after a valid restart blocks further actions and preserves the journal',()=>{
    const f=relocated()
    const active=f.recover()
    assert.equal(active.inspect(),f.id)
    writeFileSync(join(f.permit.directory,'revoked'),'withdrawn',{flag:'wx'})
    assert.throws(active.inspect)
    assert.throws(()=>active.retain(f.id))
    assert.throws(f.recover)
    assert.equal(f.readRestored().denyKey,f.key)
    assert.deepEqual(readdirSync(active.ledger),['00000001.json'])
  })

  it('holds an internally consistent rollback of all three folders before and after opening',()=>{
    const f=relocated()
    const active=f.recover()
    const paths=[f.ledger,f.ledger+'.checkpoints',join('witness',f.ledger)]
    const removed=paths.map((folder,i)=>{
      const entry=join(root,folder,'00000001.json')
      const backup=join(root,'proof-'+i)
      renameSync(entry,backup)
      return {entry,backup}
    })
    assert.throws(f.recover)
    assert.throws(active.inspect)
    for(const {entry,backup} of removed)renameSync(backup,entry)
    assert.equal(active.inspect(),f.id)
    f.approve()
    assert.equal(f.recover().inspect(),f.id)
    assert.equal(f.readRestored().denyKey,f.key)
  })

  it('requires a new independent commitment after the recovered journal advances',()=>{
    const f=relocated()
    const active=f.recover()
    f.readRestored().append({type:'ack',key:f.key})
    assert.equal(active.inspect(),f.id)
    f.approve()
    assert.throws(f.recover)
    const entry=join(root,'witness',f.ledger,'00000002.json')
    const head=createHash('sha256').update(readFileSync(entry)).digest('hex')
    f.approve({...f.proof,head})
    assert.equal(f.recover({...f.proof,head}).inspect(),f.id)
    assert(f.readRestored().acknowledged)
  })

  it('admits only one of two separate receiver processes and blocks it on revocation',async function(){
    this.timeout(120000)
    const f=relocated()
    const init={
      op:'init',cold:'recover',recovery:f.proof,now:f.t.context.mailAt+1,context:f.t.context,
      publicKey:f.t.publicKey.export({format:'pem',type:'spki'}).toString(),
    }
    function worker(){
      const child=spawn(process.execPath,['-r','./tests/setup/register.js','scripts/reconcile-validation.ts'],{
        windowsHide:true,timeout:60000,stdio:['pipe','pipe','ignore'],
        env:{NODE_ENV:'test',SystemRoot:process.env.SystemRoot,TMP:root,TEMP:root,TMPDIR:root,...f.permit.env},
      })
      const closed=once(child,'close')
      const stream=createInterface({input:child.stdout})[Symbol.asyncIterator]()
      async function send(data:unknown){
        child.stdin.write(JSON.stringify(data)+'\n')
        const result=await stream.next()
        assert(!result.done)
        return JSON.parse(result.value) as unknown
      }
      return {send,close:()=>{child.stdin.end();return closed}}
    }
    const workers=[worker(),worker()]
    try {
      const replies=await Promise.all(workers.map(w=>w.send(init)))
      const accepted=replies.map(reply=>ready.safeParse(reply).success)
      assert.equal(accepted.filter(Boolean).length,1)
      assert.deepEqual(replies[accepted.indexOf(false)],{ok:false})
      const current=workers[accepted.indexOf(true)]
      writeFileSync(join(f.permit.directory,'revoked'),'withdrawn',{flag:'wx'})
      assert.deepEqual(await current.send({op:'restart',now:epoch}),{ok:false})
      assert.deepEqual(await current.send({op:'advance',step:'save',statement:null}),{ok:false})
      assert.deepEqual(readdirSync(join(root,f.ledger)),['00000001.json'])
    } finally {
      const exits=await Promise.all(workers.map(w=>w.close()))
      for(const [code] of exits)assert.equal(code,0)
    }
  })

  it('restarts the complete driver and preserves the cancelled transfer after a stale restore',function(){
    this.timeout(240000)
    const t=mapping()
    const init={op:'init',context:t.context,publicKey:t.publicKey.export({type:'spki',format:'pem'}).toString()}
    const transfer=randomUUID()
    const message=(op:'cancel'|'status',now=epoch)=>({op:'exchange',now,request:{
      ...t.issue({v:1,issuer:'tessaras-simulation',audience:'yls-simulation',
        transfer,...t.context,op,nonce:randomUUID(),issuedAt:now}),statement:null,
    }})
    let review:Record<string,string>={}
    function launch(cold:'create'|'resume'|'recover'|undefined,request?:unknown,recovery?:unknown){
      const events:unknown[]=[{...init,cold,recovery,now:cold==='create'?epoch:t.context.mailAt+1}]
      if(request)events.push(request)
      const input=events.map(row=>JSON.stringify(row)).join('\n')+'\n'
      const output=execFileSync(process.execPath,['-r','./tests/setup/register.js','scripts/reconcile-validation.ts'],{
        input,encoding:'utf8',windowsHide:true,timeout:60000,stdio:['pipe','pipe','ignore'],
        env:{NODE_ENV:'test',SystemRoot:process.env.SystemRoot,TMP:root,TEMP:root,TMPDIR:root,...review},
      })
      assert(!output.includes('PRIVATE KEY'))
      assert(!output.includes(root))
      return output.trim().split(/\r?\n/).map(row=>JSON.parse(row) as unknown)
    }
    const first=launch('create',message('cancel'))
    const initial=ready.parse(first[0])
    assert.deepEqual(initial.counts,zero)
    acknowledged.parse(first[1])
    const ledger=readdirSync(root).find(name=>/^yls-paf-sim-[a-zA-Z0-9]{6}$/.test(name))
    assert(ledger)
    const backup=[ledger,ledger+'.checkpoints'].map((folder,i)=>{
      const original=join(root,folder,'00000001.json')
      const copy=join(root,'preserved'+i)
      renameSync(original,copy)
      return {copy,original}
    })
    assert.deepEqual(launch('resume'),[{ok:false}])
    for(const {copy,original} of backup)renameSync(copy,original)
    const signer=join(root,'keys','signer.p8')
    renameSync(signer,join(root,'saved'))
    assert.deepEqual(launch('resume'),[{ok:false}])
    renameSync(join(root,'saved'),signer)
    const results=launch('resume',message('status',t.context.mailAt+1))
    const resumed=ready.parse(results[0])
    assert.equal(resumed.publicKey,initial.publicKey)
    assert.notEqual(resumed.challenge,initial.challenge)
    assert.deepEqual(resumed.counts,zero)
    acknowledged.parse(results[1])
    assert.deepEqual(readdirSync(join(root,ledger)),['00000001.json'])
    const proof=relocate(ledger,initial.publicKey)
    const query=message('status',t.context.mailAt+2)
    assert.deepEqual(launch('recover',query,proof),[{ok:false}])
    review=issueRelease(root,proof).env
    assert.deepEqual(launch(undefined),[{ok:false}])
    assert.deepEqual(launch('recover',query,{...proof,head:'0'.repeat(64)}),[{ok:false}])
    const restored=launch('recover',query,proof)
    const next=ready.parse(restored[0])
    assert.equal(next.publicKey,initial.publicKey)
    assert.notEqual(next.challenge,resumed.challenge)
    assert.deepEqual(next.counts,zero)
    acknowledged.parse(restored[1])
    assert.deepEqual(launch('recover',query,proof),[{ok:false}])
    // A separate review can reopen the exact cancelled transfer after
    // interruption. It cannot repeat the original cancellation or billing.
    const before=readFileSync(join(root,ledger,'00000001.json'))
    const recovered=issueReconciledRelease(root,proof)
    review=recovered.env
    renameSync(recovered.decision,recovered.decision+'.held')
    assert.deepEqual(launch('recover',query,proof),[{ok:false}])
    renameSync(recovered.decision+'.held',recovered.decision)
    const reconciled=launch('recover',message('status',t.context.mailAt+3),proof)
    const final=ready.parse(reconciled[0])
    assert.equal(final.publicKey,initial.publicKey)
    assert.deepEqual(final.counts,zero)
    acknowledged.parse(reconciled[1])
    assert.deepEqual(launch('recover',query,proof),[{ok:false}])
    assert.deepEqual(readFileSync(join(root,ledger,'00000001.json')),before)
    assert.deepEqual(readdirSync(join(root,ledger)),['00000001.json'])
  })
})
