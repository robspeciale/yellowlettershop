import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { randomUUID, verify } from 'node:crypto'
import { cpSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, it } from 'mocha'
import { z } from 'zod'
import { LocalCassSimulation } from '@/lib/orders/cass-simulation'
import { approvedSelection } from '@/lib/orders/mailing-validation'
import { readPafLedger } from '@/lib/orders/paf-ledger'
import { coldAuthority } from '@/lib/orders/transfer-disaster'
import { LocalTransferReceiver } from '@/lib/orders/transfer-receiver'
import { scenario } from './validation-fixture'
import { setEnvironment } from './transfer-approval-fixture'
import { digest, hash, issueReceipt, restored } from './transfer-receipt-fixture'

describe('Delayed YLS receipts for interrupted transfers',()=>{
  let original:NodeJS.ProcessEnv
  let root:string
  let source:string
  let parent:string
  function selectMachine(path:string){
    setEnvironment({...original,TMP:path,TEMP:path,TMPDIR:path,NODE_ENV:'test'})
  }
  beforeEach(()=>{
    original={...process.env}
    parent=realpathSync(tmpdir())
    source=mkdtempSync(join(parent,'yls-dr-'))
    root=mkdtempSync(join(parent,'yls-dr-'))
    selectMachine(source)
  })
  afterEach(()=>{
    setEnvironment(original)
    for (const path of [source,root]){
      assert.equal(realpathSync(path),path)
      assert.equal(dirname(path),parent)
      assert.match(basename(path),/^yls-dr-[A-Za-z0-9]{6}$/)
      rmSync(path,{recursive:true,maxRetries:3})
    }
  })

  function exercise(stop:'completed'|'partial'|'cost'='completed'){
    const t=scenario(0,10,'',true)
    t.approve()
    const {team,ownerRef:owner,draft,revision}=t.job
    const {rows,approvedFresh:fresh}=t.data
    const {key:peer}=t.partner
    const before=Date.now()-60_000
    const mailAt=before+30_000
    t.clock.now=before
    t.proof.mailAt=t.data.mailAt=mailAt
    for(const [i,row] of rows.entries()){
      Object.assign(row,{address_line_1:(100+i)+' Example Street',address_line_2:'',state:'NY',zip:'10001'})
    }
    t.data.linked=structuredClone(rows)
    t.job.selection=approvedSelection(t.data)
    const selection=rows.map(({ref,revision})=>({ref,revision}))
    const context={link:'link-a',team,owner,draft,revision,mailAt,selection,fresh}
    const transfer=randomUUID()
    const initial=coldAuthority('create',context,peer)
    const open=(authority:typeof initial)=>new LocalTransferReceiver({
      context,ledger:authority.ledger,signingKey:authority.privateKey,publicKey:peer,
      current:()=>t.data,now:()=>t.clock.now,delayed:authority.delayed,
    })
    const request=(op:'offer'|'status'|'cancel',id:string=transfer)=>{
      const nonce=randomUUID()
      const payload={v:1,issuer:'tessaras-simulation',audience:'yls-simulation',
        transfer:id,...context,op,nonce,issuedAt:t.clock.now}
      return {...t.issue(payload),statement:op==='offer'?t.partner.statement(nonce):null}
    }
    const receiver=open(initial)
    assert.equal(receiver.exchange(request('offer')).payload.state,'accepted')
    initial.retain(transfer)
    for(const step of ['start','uploaded','processing','confirm','download','save','finish'] as const){
      if (step==='save' && stop!=='completed') break
      const next=receiver.prepare(transfer)
      assert(next.advance(step,t.partner.statement(next.challenge),initial.guid,fresh))
    }
    if (stop==='cost'){
      const cass=new LocalCassSimulation({ledger:initial.ledger,current:()=>t.job,selected:()=>fresh})
      assert(cass.reconcile(t.job.costCents,'reviewed',initial.guid))
    }
    const result=receiver.exchange(request('status')).payload
    const {receipt,completedAt}=result
    assert.equal(result.state,stop==='completed'?'completed':'uncertain')
    const name=basename(initial.ledger)
    const files=[name,name+'.checkpoints',join('witness',name)]
    for (const folder of [name,name+'.checkpoints','keys','witness']){
      cpSync(join(source,folder),join(root,folder),{recursive:true,force:false,errorOnExist:true})
    }
    selectMachine(root)
    t.clock.now=Date.now()
    const signer=initial.publicKey.export({type:'spki',format:'pem'}).toString()
    const proof=restored(root,name,signer,basename(source))
    const ledger=join(root,name)
    const read=()=>readPafLedger(ledger,[team,t.job.supplier,owner])
    const capture=()=>({
      amounts:read().billing.summary(),
      records:files.map(folder=>readdirSync(join(root,folder)).sort().map(file=>hash(readFileSync(join(root,folder,file))))),
    })
    const originalState=capture()
    const authorize=(edit:Record<string,unknown>={})=>issueReceipt(root,proof,{
      result:digest([receipt,completedAt]),
      assignment:digest([transfer,'link-a',team,owner,draft,revision,mailAt,selection.map(r=>[r.ref,r.revision]),fresh]),
      ...edit,
    })
    const recover=(edit:Record<string,unknown>={})=>{
      setEnvironment({...process.env,...authorize(edit).env})
      return open(coldAuthority('recover',context,peer,proof))
    }
    return {open,proof,context,t,initial,transfer,request,authorize,receipt,completedAt,read,recover,capture,originalState}
  }

  it('checks the exact original receipt and billing claim before accepting status',()=>{
    const f=exercise()
    const service=f.recover()
    assert.throws(()=>service.exchange(f.request('cancel')))
    assert.throws(()=>service.exchange(f.request('offer')))
    assert.throws(()=>service.prepare(f.transfer))
    assert.throws(()=>service.exchange(f.request('status',randomUUID())))
    const status=f.request('status')
    assert.throws(()=>service.exchange({...status,signature:'x'.repeat(86)}))
    for(const request of [status,status,f.request('status')]){
      const {payload}=service.exchange(request)
      assert.equal(payload.receipt,f.receipt)
      assert.equal(payload.completedAt,f.completedAt)
    }
    assert.deepEqual(f.capture(),f.originalState)
  })
  for(const stage of ['partial','cost'] as const){
    it('never upgrades a '+stage+' outcome to a completed transfer',()=>{
      const f=exercise(stage)
      assert.throws(()=>f.recover())
      assert.deepEqual(f.capture(),f.originalState)
    })
  }

  it('denies changed proof, posting, costs, job or approval even with a reviewed signature',()=>{
    const f=exercise()
    for(const edit of [{result:digest([randomUUID(),f.completedAt])},{result:digest([f.receipt,Date.now()])},
      {assignment:digest('another draft')},{observed:Number(f.completedAt)-1}]){
      assert.throws(()=>f.recover(edit))
    }
    for (const patch of [{costCents:1},{job:'job-b'},{attempt:'next'},{source:'rented'},{billingApproved:false}]){
      const saved={...f.t.job}
      Object.assign(f.t.job,patch)
      assert.throws(()=>f.recover())
      Object.assign(f.t.job,saved)
    }
    const open=f.recover()
    const prior=f.t.job.costCents
    f.t.job.costCents++
    assert.throws(()=>open.exchange(f.request('status')))
    f.t.job.costCents=prior
    assert.throws(()=>open.exchange(f.request('status')))
    const current=f.recover()
    f.t.data.approvedFresh.pop()
    assert.throws(()=>current.exchange(f.request('status')))
    assert.throws(()=>f.recover())
    assert.deepEqual(f.capture(),f.originalState)
  })
  it('refuses a valid but later journal state even with an intact prefix',()=>{
    const f=exercise()
    const service=f.recover()
    f.read().append({type:'disconnect',key:randomUUID()})
    assert.throws(()=>service.exchange(f.request('status')))
    assert.deepEqual(f.capture().amounts,f.originalState.amounts)
  })

  it('restarts separate receiver processes without another transaction or reusable approval',function(){
    this.timeout(180000)
    const f=exercise()
    const init={op:'init',cold:'recover',context:f.context,recovery:f.proof,now:f.t.clock.now,
      publicKey:f.t.partner.key.export({type:'spki',format:'pem'}).toString()}
    const send=(env:Record<string,string>,commands:unknown[]=[])=>{
      const input=[init,...commands].map(row=>JSON.stringify(row)).join('\n')+'\n'
      const output=execFileSync(process.execPath,['-r','./tests/setup/register.js','scripts/reconcile-validation.ts'],{
        input,encoding:'utf8',windowsHide:true,timeout:50000,stdio:['pipe','pipe','ignore'],
        env:{NODE_ENV:'test',SystemRoot:process.env.SystemRoot,TMP:root,TEMP:root,TMPDIR:root,...env},
      })
      assert(!output.includes('PRIVATE KEY') && !output.includes(root) && !output.includes(env.MACHINE_RECEIPT_PROOF))
      return output.trim().split(/\r?\n/).map(line=>JSON.parse(line) as unknown)
    }
    const counts={reservations:1,processingClaims:1,downloadClaims:1,settlements:1}
    const query=(op:'status'|'cancel'|'offer')=>({op:'exchange',request:f.request(op),now:f.t.clock.now})
    const status=query('status')
    const steps=['start','uploaded','processing','confirm','download','save','finish']
      .map(step=>({op:'advance',step,statement:null,now:f.t.clock.now}))
    const record=f.authorize()
    const first=send(record.env,[status,...steps,query('offer'),query('cancel'),status])
    assert.equal(first.length,12)
    const replay=send(record.env)
    assert.deepEqual(replay,[{ok:false}])
    const restored=send(f.authorize().env,[query('status')])
    const ready=z.object({ok:z.boolean(),counts:z.record(z.number())})
    const response=z.object({response:z.object({payload:z.record(z.unknown()),signature:z.string()})})
    for (const [i,result] of first.entries()){
      const parsed=ready.parse(result)
      assert.equal(parsed.ok,i===0||i===1||i===11)
      assert.deepEqual(parsed.counts,counts)
    }
    assert.deepEqual(ready.parse(restored[0]),{ok:true,counts})
    for (const row of [first[1],first[11],restored[1]]){
      const {payload,signature}=response.parse(row).response
      assert(verify(null,Buffer.from(JSON.stringify(payload)),f.initial.publicKey,Buffer.from(signature,'base64url')))
      assert.equal(payload.state,'completed')
      assert.equal(payload.receipt,f.receipt)
      assert.equal(payload.completedAt,f.completedAt)
    }
    assert.deepEqual(f.capture(),f.originalState)
  })
})
