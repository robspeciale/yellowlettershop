import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import { allowSchema, type StaffAction, viewSchema } from '@/lib/paf/contract'
import { examples, orchard } from '@/lib/paf/fixtures'
import { leaseMs, testIntakeMs, testValidityMs } from '@/lib/paf/registry'
import { PafService, type Store } from '@/lib/paf/service'
import fixtures from './fixtures.json'

class Memory implements Store {
  version=0
  value:string|null=null
  async read(){return {version:this.version,value:this.value}}
  async write(version:number,value:string){
    if(this.version!==version)return false
    this.version++
    this.value=value
    return true
  }
}
const scope={app:'yls',role:'app',scope:'team-a',supplier:'supplier-a'} as const
const staff={role:'staff',actor:'staff-1'} as const
const other={role:'staff',actor:'staff-2'} as const
const submitter={...scope,role:'submitter'} as const
const input={details:orchard,ownerRef:'owner-a',key:'initial'}
const start:StaffAction[]=['link','claim','begin']
const approve:StaffAction[]=[...start,'sent','approve']
async function scenario(){
  assert.deepEqual(fixtures.details,orchard)
  const db=new Memory()
  let clock=Date.parse('2026-12-19T12:00:00Z')
  const service=new PafService(db,()=>clock)
  const {ref}=viewSchema.parse(await service.call('request',scope,input))
  const status=async()=>viewSchema.parse(await service.call('status',scope,{ref}))
  const update=async(action:StaffAction)=>service.staff(staff,{ref,revision:(await status()).revision,action})
  async function flow(actions:StaffAction[]){for(const action of actions)await update(action)}
  const tick=(n:number)=>{clock+=n}
  const attempt=async()=>({ref,ownerRef:input.ownerRef,key:'id-1',revision:(await status()).revision,job:'job',attempt:'run'})
  return {db,service,ref,status,update,flow,tick,attempt}
}

describe('PAF-1 joint decision rules',()=>{
  it('never links by email or gives matching data to unrelated scopes',async()=>{
    const {service,flow,ref}=await scenario()
    await flow(approve)
    const unknown=viewSchema.parse(await service.call('request',{...scope,scope:'team-b'},input))
    const wrong=viewSchema.parse(await service.call('request',scope,{...input,ownerRef:'other',key:'b'}))
    for(const x of [unknown,wrong]){
      assert.equal(x.status,'needs_details')
      assert.equal(x.verifiedAt,null)
      await assert.rejects(()=>service.staff(staff,{ref:x.ref,revision:1,action:'link'}))
    }
    await assert.rejects(()=>service.call('status',{...scope,supplier:'supplier-b'},{ref}))
    const second=viewSchema.parse(await service.call('request',{...scope,supplier:'supplier-b'},input))
    const linked=await service.staff(staff,{ref:second.ref,revision:1,action:'link'})
    assert.equal(linked.rows.at(-1)?.status,'ready')
    await assert.rejects(()=>service.call('request',scope,{...input,details:examples[2]}))
    assert.equal((await service.staff(staff)).rows.length,4)
  })

  it('merges verified aliases once and protects the supplier cycle across workstations',async()=>{
    const {service,ref,update,status}=await scenario()
    const alias=viewSchema.parse(await service.call('request',scope,{...input,key:'alias',ownerRef:'alias-a',details:examples[1]}))
    await Promise.all([update('link'),service.staff(other,{ref:alias.ref,revision:1,action:'link'})])
    const replay=await service.call('request',scope,{...input,key:'repeat',ownerRef:'alias-a',details:examples[1]})
    assert.equal(viewSchema.parse(replay).ref,alias.ref)
    await assert.rejects(()=>service.call('request',scope,{...input,key:'changed',ownerRef:'alias-a'}))
    const results=await Promise.allSettled([update('claim'),service.staff(other,{ref:alias.ref,revision:2,action:'claim'})])
    assert.equal(results.filter(r=>r.status==='fulfilled').length,1)
    const {rows}=await service.staff(staff)
    assert.equal(rows[0].assignee,rows[1].assignee)
    assert.equal(rows[0].revision,(await status()).revision)
    await assert.rejects(()=>service.staff(staff,{ref,revision:2,action:'begin'}))
  })
  it('expires idle claims but never converts a lost send into another send',async()=>{
    const {service,flow,ref,tick,status}=await scenario()
    await flow(['link','claim'])
    tick(leaseMs)
    await service.staff(other,{ref,revision:3,action:'claim'})
    await assert.rejects(()=>service.staff(staff,{ref,revision:4,action:'begin'}))
    await service.staff(other,{ref,revision:4,action:'begin'})
    tick(leaseMs)
    assert.equal((await status()).status,'review')
    assert.deepEqual((await service.staff(staff)).rows[0].actions,['resolve','withdraw'])
    await flow(['resolve','check','approve'])
    assert.equal((await status()).status,'verified')
  })
  for(const elapsed of [300,365]) it(`keeps one ID and restarts 365 days at fresh approval after day ${elapsed}`,async()=>{
    const {service,flow,status,update,tick,attempt,ref}=await scenario()
    const day=86_400_000
    await flow(approve)
    const initial=await status()
    const old=await attempt()
    const first=allowSchema.parse(await service.call('verify',submitter,old))
    tick(elapsed*day)
    assert.equal((await status()).status,elapsed<365?'verified':'expired')
    await update('renew')
    await assert.rejects(()=>service.staff(staff,{ref,action:'renew',revision:initial.revision}))
    await assert.rejects(()=>update('approve'))
    await flow(['claim','begin','sent','check'])
    assert.equal((await status()).status,'pending')
    assert.equal((await status()).expiresAt,null)
    const next={...await attempt(),key:'new-job',job:'renewal'}
    await assert.rejects(()=>service.call('verify',submitter,next))
    // The fixture's owner renewal and staff verification happen on the same day.
    tick(2*day)
    await update('approve')
    const renewed=await status()
    const date=Date.parse(initial.verifiedAt!)+(elapsed+2)*day
    assert.equal(Date.parse(renewed.verifiedAt!),date)
    assert.equal(Date.parse(renewed.expiresAt!),date+365*day)
    await assert.rejects(()=>service.call('verify',submitter,next))
    await assert.rejects(()=>service.call('verify',submitter,{...old,key:'repeat',revision:renewed.revision}))
    const second=allowSchema.parse(await service.call('verify',submitter,{...next,revision:renewed.revision}))
    assert(first.pafId===second.pafId)
    assert(!JSON.stringify([renewed,await service.staff(staff)]).includes(first.pafId))
    tick(365*day-1)
    assert.equal((await status()).status,'verified')
    tick(1)
    assert.equal((await status()).status,'expired')
  })

  it('holds linked scopes during renewal and cannot revive a disconnected scope',async()=>{
    const {service,flow,status,update}=await scenario()
    await flow(approve)
    const workspace={...scope,app:'tessaras',scope:'workspace-a'} as const
    const {ref}=viewSchema.parse(await service.call('request',workspace,input))
    const sibling=async()=>viewSchema.parse(await service.call('status',workspace,{ref}))
    await service.staff(other,{ref,revision:1,action:'link'})
    const initial=await sibling()
    assert.equal(initial.status,'verified')
    await update('renew')
    assert.equal((await sibling()).status,'ready')
    await assert.rejects(()=>service.staff(other,{ref,revision:initial.revision,action:'renew'}))
    await flow(['claim','begin','sent'])
    assert.equal((await sibling()).status,'pending')
    await service.call('revoke',workspace,{ref,key:'leave'})
    await update('approve')
    assert.equal((await status()).status,'verified')
    assert.equal((await sibling()).status,'revoked')
  })

  it('holds on missing validity, exact expiry, stale decisions and incompatible data',async()=>{
    const {service,flow,status,tick,attempt,db}=await scenario()
    await flow(approve)
    const current=await attempt()
    const saved=db.value!
    const state=JSON.parse(saved)
    state.cycles['supplier-a/owner-a'].expiresAt=null
    db.value=JSON.stringify(state)
    await assert.rejects(()=>service.call('verify',submitter,current))
    db.value=saved
    tick(testValidityMs)
    assert.equal((await status()).status,'expired')
    await assert.rejects(()=>service.call('verify',submitter,current))
    await flow(['renew','claim','begin','sent','approve'])
    await assert.rejects(()=>service.call('verify',submitter,current))
    const next=await attempt()
    const results=await Promise.allSettled([service.call('verify',submitter,next),
      service.call('verify',submitter,{...next,key:'new-key'})])
    assert.equal(results.filter(r=>r.status==='fulfilled').length,1)
    assert(!JSON.stringify((await service.staff(staff))).includes('SIM-'))
    assert(!JSON.stringify(JSON.parse(db.value!).changes).match(/SIM-|Example|@/))
  })
  it('keeps revocations effective after an old snapshot and rejects stale reconciliation',async()=>{
    const {service,flow,ref,db,status,attempt}=await scenario()
    await flow(approve)
    const original=await db.read()
    const check=await attempt()
    await service.call('revoke',scope,{ref,key:'disconnect'})
    const latest=await db.read()
    const cold=new PafService(db)
    await assert.rejects(()=>cold.call('status',scope,{ref}))
    assert(cold.paused)
    await cold.reconcile(latest.version)
    assert.equal(viewSchema.parse(await cold.call('status',scope,{ref})).status,'revoked')
    Object.assign(db,original)
    await assert.rejects(()=>service.call('verify',submitter,check))
    await assert.rejects(()=>service.reconcile(original.version))
    assert(service.paused)
    Object.assign(db,latest)
    await assert.rejects(()=>status())
    await service.reconcile(latest.version)
    assert.equal((await status()).status,'revoked')
    await assert.rejects(()=>service.call('verify',submitter,check))
    assert(!db.value?.match(/Example Orchard|SIM-/))
  })
  it('purges abandoned intake, holds uncertain records and never exposes IDs to a customer',async()=>{
    const {tick,status,db}=await scenario()
    tick(testIntakeMs)
    assert.equal((await status()).status,'revoked')
    assert(!db.value?.includes(orchard.email))
    const open=await scenario()
    await open.flow(start)
    open.service.pause()
    await assert.rejects(()=>open.service.reconcile(open.db.version))
    await assert.rejects(()=>open.status())
    await open.service.reconcile(open.db.version,{actor:staff.actor,confirmedPending:[open.ref],closedRequests:[]})
    assert.equal((await open.status()).status,'pending')
    await open.service.call('revoke',scope,{ref:open.ref,key:'disconnect'})
    const cold=new PafService(open.db)
    await assert.rejects(()=>cold.reconcile(open.db.version))
    await cold.reconcile(open.db.version,{actor:staff.actor,confirmedPending:[],closedRequests:[open.ref]})
    assert.equal(viewSchema.parse(await cold.call('status',scope,{ref:open.ref})).status,'revoked')
    assert(!open.db.value?.includes(orchard.email))
  })
})
