import { strict as assert } from 'node:assert'
import { generateKeyPairSync, randomUUID, verify } from 'node:crypto'
import { readFileSync, readdirSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, it } from 'mocha'
import { LocalTransferReceiver, type progressStep } from '@/lib/orders/transfer-receiver'
import { LocalCassSimulation } from '@/lib/orders/cass-simulation'
import { readPafLedger } from '@/lib/orders/paf-ledger'
import { billingClaim } from '@/lib/orders/billing-reservation'
import { epoch, scenario } from './validation-fixture'
import type { z } from 'zod'

type Step = z.infer<typeof progressStep>
type Operation = 'offer'|'status'|'cancel'
function fixture(count=10,covered=0) {
  const t = scenario(covered,count+covered,undefined,true)
  t.approve()
  const keys = generateKeyPairSync('ed25519')
  const {team,ownerRef:owner,draft,revision} = t.job
  const {mailAt,rows} = t.data
  const selection = rows.map(({ref,revision})=>({ref,revision})).sort((a,b)=>a.ref<b.ref?-1:a.ref>b.ref?1:0)
  const context = {link:'link-a',team,owner,draft,revision,mailAt,selection,fresh:[...t.data.approvedFresh].sort()}
  const transfer = randomUUID()
  const guid = randomUUID()
  const open = ()=>new LocalTransferReceiver({
    context,ledger:t.ledger,current:()=>t.data,now:()=>t.clock.now,
    publicKey:t.partner.key, signingKey:keys.privateKey,
  })
  const build = (op:Operation,patch:Record<string,unknown>={})=>{
    const payload = {
      v:1,issuer:'tessaras-simulation',audience:'yls-simulation',transfer,...context,op,
      nonce:randomUUID(),issuedAt:t.clock.now,...patch,
    }
    return {...t.issue(payload),statement:op==='offer'?t.partner.statement(payload.nonce):null}
  }
  const invoke = (op:Operation)=>{
    const request = build(op)
    const result = open().exchange(request)
    assert(verify(null,Buffer.from(JSON.stringify(result.payload)),keys.publicKey,
      Buffer.from(result.signature,'base64url')))
    assert.equal(result.payload.nonce,(request.payload as {nonce:string}).nonce)
    assert.equal(result.payload.transfer,transfer)
    return result.payload
  }
  const advance = (step:Step,saved=context.fresh,id:string=guid)=>{
    const request = open().prepare(transfer)
    return request.advance(step,t.partner.statement(request.challenge),id,saved)
  }
  const start = ()=>{
    assert.equal(invoke('offer').state,'accepted')
    assert(advance('start'))
    assert.equal(invoke('status').state,'uncertain')
  }
  const download = ()=>{
    start()
    for (const step of ['uploaded','processing','confirm','download'] as const) assert(advance(step))
  }
  const bypass = ()=>new LocalCassSimulation({
    ledger:t.ledger,current:()=>({...t.job,rows:count}),selected:()=>context.fresh,now:()=>t.clock.now,
  })
  return {t,context,transfer,guid,build,invoke,open,advance,start,download,bypass}
}

describe('Automatic validation receipt recovery',()=>{
  let original:NodeJS.ProcessEnv
  beforeEach(()=>{
    original = process.env
    process.env = {...original,NODE_ENV:'test'}
  })
  afterEach(()=>{ process.env = original })

  it('holds outside the isolated test environment',()=>{
    const f = fixture()
    process.env = {...original,NODE_ENV:'production'}
    assert.throws(()=>f.open())
    assert.equal(f.t.summary().reservations,0)
  })

  it('recovers a lost acceptance and returns only the verified original completion after restart',()=>{
    const f = fixture(10,2)
    const offer = f.build('offer')
    assert.throws(()=>f.invoke('status'))
    f.open().exchange(offer)
    for (const op of ['status','offer','status'] as const) {
      const row = f.invoke(op)
      assert.equal(row.state,'accepted')
      assert.equal(row.sequence,1)
      assert.equal(row.receipt,null)
      assert.equal(row.completedAt,null)
    }
    assert.equal(f.t.summary().attempts,0)
    f.download()
    assert(!f.advance('save',f.context.fresh.slice(1)))
    assert(!f.advance('save',f.context.fresh,randomUUID()))
    assert(!f.advance('finish'))
    assert.equal(f.invoke('status').state,'uncertain')
    assert(f.advance('save'))
    assert.equal(f.invoke('status').state,'uncertain')
    f.t.clock.now++
    assert(f.advance('finish'))
    const done = f.invoke('status')
    assert.equal(done.state,'completed')
    assert.equal(done.sequence,3)
    assert.equal(done.completedAt,epoch+1)
    assert(done.receipt)
    assert.notEqual(done.receipt,f.guid)
    f.t.clock.now += 500_000
    for (const op of ['cancel','status','status'] as const) {
      const row = f.invoke(op)
      assert.equal(row.receipt,done.receipt)
      assert.equal(row.completedAt,done.completedAt)
      assert.equal(row.sequence,3)
    }
    const {reservations,processingClaims,downloadClaims,settlements} = f.t.summary()
    assert.deepEqual([reservations,processingClaims,downloadClaims,settlements],[1,1,1,1])
    const journal = readdirSync(f.t.ledger).map(name=>readFileSync(join(f.t.ledger,name),'utf8')).join('')
    for (const raw of ['Fictional',f.guid,f.transfer,'row-1','team-a','owner-a','link-a','draft-a','PRIVATE KEY'])
      assert(!journal.includes(raw))
  })

  for (const first of ['absent','accepted']) it('fences a late start on cancellation from '+first,()=>{
    const f = fixture()
    const stale = f.build('offer')
    if (first==='accepted') f.open().exchange(stale)
    const waiting = f.open().prepare(f.transfer)
    const proof = f.t.partner.statement(waiting.challenge)
    for (const op of ['cancel','cancel','status'] as const) assert.equal(f.invoke(op).state,'cancelled')
    assert.equal(f.open().exchange(stale).payload.state,'cancelled')
    assert(!waiting.advance('start',proof,f.guid,f.context.fresh))
    assert(!f.advance('start'))
    assert(!f.bypass().start())
    assert.equal(f.t.open().start().outcome,'hold')
    assert.throws(()=>f.open().exchange(f.build('offer',{transfer:randomUUID()})))
    assert.equal(f.t.summary().reservations,0)
  })

  it('never issues non-use evidence when another reservation has won the journal slot',()=>{
    const f = fixture()
    assert(f.t.open().start().outcome==='fresh')
    assert.throws(()=>f.invoke('cancel'))
    assert.throws(()=>f.invoke('offer'))
    assert.equal(f.t.summary().reservations,1)
  })

  for (const winner of ['cancel','reserve']) it('prevents a second journal writer after '+winner+' wins',()=>{
    const f = fixture()
    f.invoke('offer')
    const {team,supplier,ownerRef} = f.t.job
    const prepared = readPafLedger(f.t.ledger,[team,supplier,ownerRef])
    // Rehearse a process paused between authorization and exclusive append.
    // The winning process commits after this reader saw an unclaimed draft.
    const first = readFileSync(join(f.t.ledger,'00000001.json'),'utf8')
    const {event} = JSON.parse(first) as {
      event:{type:'assignment';transfer:string;draft:string;binding:string}
    }
    if (winner==='cancel') {
      assert.equal(f.invoke('cancel').state,'cancelled')
      assert.throws(()=>prepared.append({
        type:'routed',binding:event.binding,receipt:null,
        event:billingClaim(f.t.job,f.context.fresh,f.t.clock.now),
      }),{code:'EEXIST'})
      assert.equal(f.t.summary().reservations,0)
      assert.equal(f.invoke('status').state,'cancelled')
    } else {
      assert(f.advance('start'))
      assert.throws(()=>prepared.append({...event,action:'cancel'}),{code:'EEXIST'})
      assert.equal(f.invoke('cancel').state,'uncertain')
      assert.equal(f.t.summary().reservations,1)
    }
  })

  it('keeps an interrupted processing claim on hold after cancellation and blocks a fresh download',()=>{
    const f = fixture()
    f.start()
    assert(f.advance('uploaded'))
    assert(f.advance('processing'))
    assert.equal(f.invoke('cancel').state,'uncertain')
    assert(f.advance('confirm'))
    assert(!f.advance('download'))
    assert(!f.bypass().claimDownload(f.guid))
    assert.equal(f.invoke('status').state,'uncertain')
    assert.equal(f.t.summary().processingClaims,1)
    assert.equal(f.t.summary().downloadClaims,0)
  })

  it('cannot resume a cancelled start through the previous path, even with unchanged authority',()=>{
    const f = fixture()
    f.start()
    assert.equal(f.invoke('cancel').state,'uncertain')
    assert(f.advance('uploaded'))
    assert(!f.advance('processing'))
    assert(!f.t.open().claimProcessing(f.guid))
    assert(!f.bypass().claimProcessing(f.guid))
    assert.equal(f.t.summary().processingClaims,0)
  })

  it('reconciles a lost cancel reply after late upload without spending on processing',()=>{
    const f = fixture()
    f.start()
    const dropped = f.build('cancel')
    f.t.clock.now += 1000
    // The first cancel never reached the receiver. The original upload
    // acknowledgment arrived before the sender could repeat cancellation.
    assert(f.advance('uploaded'))
    const inFlight = f.open().prepare(f.transfer)
    const proof = f.t.partner.statement(inFlight.challenge)
    f.invoke('cancel') // Receiver committed, but the response was lost.
    const delayed = f.open().exchange(dropped).payload
    assert.equal(delayed.state,'uncertain')
    assert.equal(f.invoke('cancel').state,'uncertain')
    assert(!inFlight.advance('processing',proof,f.guid,f.context.fresh))
    assert(!f.advance('processing'))
    assert(!f.advance('start'))
    const {reservations,processingClaims,settlements,unresolved} = f.t.summary()
    assert.deepEqual([reservations,processingClaims,settlements,unresolved],[1,0,0,true])
  })

  for (const state of ['accepted','cancelled','started']) {
    it('retains the draft fence across actors and new revisions when '+state,()=>{
      const f = fixture()
      f.invoke('offer')
      if (state==='cancelled') f.invoke('cancel')
      if (state==='started') assert(f.advance('start'))
      const prior = f.t.summary()
      f.t.job.actor = 'other-operator'
      f.t.job.actorTeam = 'wrong-team'
      assert.throws(()=>f.invoke('status'))
      f.t.job.actorTeam = f.t.job.team
      assert.throws(()=>f.open().exchange(f.build('offer',{transfer:randomUUID()})))
      Object.assign(f.t.job,{draft:'DRAFT-A',revision:2,listRevision:2,job:'other-job',attempt:'other-attempt'})
      assert(!f.bypass().start())
      assert.throws(()=>f.invoke('status'))
      assert.deepEqual(f.t.summary(),prior)
    })
  }

  it('retains the original exposure and can finish prior downloaded evidence after cancellation',()=>{
    const f = fixture()
    f.download()
    assert.equal(f.invoke('cancel').state,'uncertain')
    assert(!f.advance('save',[...f.context.fresh.slice(1),'alien']))
    assert(!f.advance('start'))
    assert(!f.advance('download'))
    assert(f.advance('save'))
    assert(f.advance('finish'))
    assert(!f.advance('finish'))
    assert.equal(f.invoke('status').state,'completed')
    assert.equal(f.t.summary().settlements,1)
    assert.equal(f.t.summary().downloadClaims,1)
  })

  it('does not convert a staff expense decision to delivery proof or non-use evidence',()=>{
    const f = fixture()
    f.start()
    assert(f.bypass().reconcile(f.t.job.costCents,'reviewed'))
    assert.equal(f.invoke('cancel').state,'uncertain')
    assert.equal(f.invoke('status').state,'uncertain')
    assert.equal(f.t.summary().settlements,0)
  })

  for (const field of ['draft','link','team','owner','revision','selection','fresh','mailAt','nonce','issuedAt','issuer','op']) {
    it('rejects the wrong '+field+' even under an authentic signature',()=>{
      const f = fixture()
      const bad = {revision:2,selection:f.context.selection.slice(1),fresh:f.context.fresh.slice().reverse(),
        issuedAt:epoch-60000,mailAt:epoch+50000} as Record<string,unknown>
      assert.throws(()=>f.open().exchange(f.build('cancel',{[field]:bad[field]??'other'})))
      assert.equal(f.invoke('offer').state,'accepted')
    })
  }

  it('requires the current proof and exact page of covered rows, independent of envelope signature',()=>{
    const f = fixture(10,2)
    const request = f.build('offer')
    const nonce = (request.payload as {nonce:string}).nonce
    for (const statement of [null,f.t.partner.statement(randomUUID()),f.t.issue({...f.t.proof,challenge:nonce,rows:[]})])
      assert.throws(()=>f.open().exchange({...request,statement}))
    assert.throws(()=>f.open().exchange({...request,signature:'A'.repeat(86)}))
    assert.throws(()=>f.open().exchange({...f.build('status'),statement:request.statement}))
    assert.throws(()=>f.open().exchange(f.build('offer',{issuedAt:epoch+1})))
    assert.throws(()=>f.open().exchange({...request,approval:true}))
    assert.equal(f.invoke('offer').state,'accepted')
    assert.equal(f.t.summary().reservations,0)
  })

  it('invalidates prepared work on permission change or stale statement',()=>{
    const f = fixture()
    f.invoke('offer')
    const pending = f.open().prepare(f.transfer)
    const proof = f.t.partner.statement(pending.challenge)
    f.t.data.linkActive = false
    assert.throws(()=>pending.advance('start',proof,f.guid,f.context.fresh))
    assert.throws(()=>f.invoke('status'))
    f.t.data.linkActive = true
    assert(!pending.advance('start',proof,f.guid,f.context.fresh))
    assert(!f.open().prepare(f.transfer).advance('start',proof,f.guid,f.context.fresh))
    assert.equal(f.t.summary().reservations,0)
  })

  it('never releases a missing journal record on restart',()=>{
    const f = fixture()
    f.start()
    const last = readdirSync(f.t.ledger).sort().at(-1)!
    renameSync(join(f.t.ledger,last),join(f.t.ledger,last+'.held'))
    assert.throws(()=>f.invoke('status'))
    assert.throws(()=>f.invoke('cancel'))
    assert.throws(()=>f.advance('start'))
  })

  for (const count of [1,2]) it('can cancel a held '+count+'-address selection without a fresh purchase',()=>{
    const f = fixture(count)
    f.invoke('offer')
    assert(!f.advance('start'))
    assert.equal(f.invoke('cancel').state,'cancelled')
    assert.equal(f.t.summary().reservations,0)
  })
})
