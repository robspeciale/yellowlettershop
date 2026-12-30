import { strict as assert } from 'node:assert'
import { commandSchema, currentTarget, incidentReminder, recommendation, type Action, type Reviewer } from '@/lib/fulfillment/shadow-contract'
import { digest, ShadowConflict, ShadowDenied, startShadow, updateShadow } from '@/lib/fulfillment/shadow-review'
import { fictionalEvidence } from './shadow-data.fixture'

const lead:Reviewer={role:'super_admin',actor:'staff-000000000001'}
const admin:Reviewer={role:'admin',actor:'staff-000000000002'}
const reason='Checked both pages and the sample record'
function session() {
  const {data,fingerprint,startedAt}=fictionalEvidence()
  let state=startShadow(data,fingerprint,startedAt)
  const row=(id:number)=>state.cases.find(item=>item.id==='YLS-'+id)!
  const target=(id:number)=>currentTarget(row(id))
  const last=(id:number)=>row(id).revisions.at(-1)!
  function apply(action:Action,actor=lead) {
    const command=commandSchema.parse({version:state.version,evidence:fingerprint,action})
    state=updateShadow(state,data,command,actor,startedAt)
    return state
  }
  return {row,target,last,apply,read:()=>state,startedAt,data,fingerprint,
    review:(id:number,role=lead)=>apply({type:'review',...target(id),reason},role),
    request:(id:number,hash=last(id).draftHash)=>apply({type:'request',...target(id),reason,draftHash:hash}),
    receive:(id:number)=>apply({type:'receive',...target(id)})}
}

describe('Stage 3 fictional proof review',()=>{
  it('rejects live settings, extra inputs, invalid limits, silent overrides and unknown commands',()=>{
    const {fingerprint:evidence,target,read}=session()
    const settings={type:'rules',rules:read().rules,reason}
    for (const action of [{type:'send'},{type:'approve'},{type:'release'},{type:'resume',reason,role:'super_admin'},
      {type:'review',...target(1046),reason:'  '},{type:'receive',...target(1042),variant:'match'},
      ...[{autoApprove:true},{maxSpecks:9},{maxChannelDelta:-1},{maxChannelDelta:3},{maxSpecks:1.5}].map(extra=>(
        {...settings,rules:{...settings.rules,...extra}}))]) {
      assert.equal(commandSchema.safeParse({version:0,evidence,action}).success,false)
    }
  })
  it('rejects stale versions, evidence, revision numbers, job IDs and proof hashes without side effects',()=>{
    const {data,startedAt,read,target,apply,fingerprint:evidence}=session()
    const command={version:0,evidence,action:{type:'review' as const,...target(1046),reason}}
    for (const change of [{version:1},{evidence:digest('different')}])
      assert.throws(()=>updateShadow(read(),data,{...command,...change},lead,startedAt),ShadowConflict)
    for (const change of [{job:'YLS-1000'},{revision:1},{proof:digest('other')},{proof:null}])
      assert.throws(()=>apply({...command.action,...change}),ShadowConflict)
    assert.equal(read().version,0)
  })
  it('prevents decisions on canceled, unverified, unpaid, failed, pending, uncertain and mismatched jobs',()=>{
    const {review,read,row,receive}=session()
    for(const id of [1037,1038,1039,1040,1041,1042,1043,1044,1047,1048])
      assert.throws(()=>review(id),ShadowConflict)
    assert.throws(()=>receive(1037),ShadowConflict)
    assert.equal(recommendation(row(1039),read()),'Capture unconfirmed')
    assert.equal(read().events.length,0)
  })
  it('records a reason for a minor difference only once and restricts final decisions to the lead',()=>{
    const {review,read,row,apply}=session()
    apply({type:'rules',rules:{...read().rules,recommendMinor:false},reason})
    assert.equal(recommendation(row(1045),read()),'Manual review')
    assert.throws(()=>review(1045,admin),ShadowDenied)
    const result=review(1045)
    assert.equal(result.events.at(-1)?.details,reason)
    assert.equal(result.events.at(-1)?.actor,lead.actor)
    assert.equal(row(1045).status,'reviewed')
    assert.throws(()=>review(1045),ShadowConflict)
    assert.equal(row(1046).revisions.length,2)
    review(1046)
  })
  it('pauses pending decisions and new recommendations until a super admin resumes',()=>{
    const {review,request,apply,receive,row,read}=session()
    apply({type:'pause',reason},admin)
    assert.throws(()=>review(1046),ShadowConflict)
    assert.throws(()=>request(1048),ShadowConflict)
    receive(1042)
    assert.equal(recommendation(row(1042),read()),'Recommendations paused')
    assert.throws(()=>review(1042),ShadowConflict)
    assert.throws(()=>apply({type:'resume',reason},admin),ShadowDenied)
    apply({type:'resume',reason})
    review(1042)
  })
  it('detects a recurring discrepancy and a new issue before a clean revision, keeping all versions',()=>{
    const {request,receive,last,review,row}=session()
    const first=structuredClone(last(1048))
    assert.match(first.draft,/Page 2/)
    request(1048)
    assert.throws(()=>request(1048),ShadowConflict)
    receive(1048)
    assert.equal(last(1048).remaining,1)
    assert.equal(last(1048).resolved,0)
    assert.throws(()=>review(1048),ShadowConflict)
    request(1048)
    receive(1048)
    assert.equal(last(1048).introduced,1)
    assert.equal(last(1048).resolved,1)
    assert.throws(()=>review(1048),ShadowConflict)
    request(1048)
    receive(1048)
    assert.equal(last(1048).resolved,1)
    assert.equal(row(1048).revisions.length,4)
    assert.deepEqual(row(1048).revisions[0],first)
    review(1048)
  })
  it('binds a decision to the saved correction and keeps edits in local history',()=>{
    const {last,apply,request,target,read}=session()
    const hash=last(1047).draftHash
    const draft='Please restore the original ten dollar amount.'
    apply({type:'edit',...target(1047),draft,changesContent:false},admin)
    assert.throws(()=>request(1047,hash),ShadowConflict)
    request(1047)
    assert.deepEqual(read().events.map(e=>e.details),[draft,reason+'\n'+draft])
  })
  it('requires new consent for changed content even if a lead tries to clear the hold',()=>{
    const {apply,request,target,row,receive}=session()
    apply({type:'edit',...target(1047),draft:'Change the approved offer.',changesContent:true})
    assert.ok(row(1047).newApproval)
    assert.throws(()=>apply({type:'clearHold',...target(1047),reason}),ShadowConflict)
    assert.throws(()=>request(1047),ShadowConflict)
    assert.throws(()=>receive(1047),ShadowConflict)
  })
  it('keeps holds and read-only settings separate from the emergency stop',()=>{
    const {read,apply,target,review}=session()
    apply({type:'hold',...target(1046),reason},admin)
    assert.throws(()=>review(1046),ShadowConflict)
    assert.throws(()=>apply({type:'clearHold',...target(1046),reason},admin),ShadowDenied)
    apply({type:'clearHold',...target(1046),reason})
    const rules={...read().rules,adminEditing:false}
    assert.throws(()=>apply({type:'rules',rules,reason},admin),ShadowDenied)
    apply({type:'rules',rules,reason})
    assert.throws(()=>apply({type:'hold',...target(1046),reason},admin),ShadowDenied)
    apply({type:'pause',reason},admin)
  })
  it('rechecks only measured noise, updates counts and protects edited corrections',()=>{
    const {read,apply,last,target,review,row}=session()
    apply({type:'compare',...target(1041)})
    assert.equal(row(1041).status,'correction')
    apply({type:'rules',rules:{...read().rules,maxSpecks:6},reason})
    assert.equal(last(1044).comparison.grade,'B')
    assert.equal(last(1044).introduced,0)
    assert.match(read().events.at(-1)?.details??'',/C → B/)
    assert.equal(last(1047).comparison.grade,'D')
    assert.equal(last(1043).comparison.grade,'E')
    apply({type:'rules',rules:{...read().rules,maxSpecks:0},reason})
    assert.equal(last(1045).introduced,1)
    assert.throws(()=>review(1045),ShadowConflict)
    apply({type:'edit',...target(1045),draft:'Check this speck.',changesContent:false})
    assert.throws(()=>apply({type:'rules',rules:{...read().rules,maxSpecks:6},reason}),ShadowConflict)
    assert.equal(last(1045).draft,'Check this speck.')
    assert.equal(read().rulesVersion,3)
  })
  it('keeps the frozen approval and mailing list identical across every revision',()=>{
    for(const field of ['originalSha256','listRevision'] as const) {
      const {data,request,receive}=session()
      request(1047)
      data.variants.match.comparison[field]=digest('replacement')
      assert.throws(()=>receive(1047),ShadowConflict)
    }
  })
  it('reconciles an uncertain correction once without a resend',()=>{
    const {apply,request,receive,target,row}=session()
    const receipt={type:'reconcile' as const,...target(1040),reason}
    assert.throws(()=>request(1040),ShadowConflict)
    assert.throws(()=>receive(1040),ShadowConflict)
    assert.throws(()=>apply(receipt,admin),ShadowDenied)
    apply(receipt)
    assert.throws(()=>apply(receipt),ShadowConflict)
    assert.equal(row(1040).incidentAt,undefined)
    receive(1040)
  })
  it('alerts at the 15 and 30 minute boundaries without clearing the incident',()=>{
    const {row,apply,target}=session()
    const alert=(minute:number)=>incidentReminder(row(1043),Date.parse(row(1043).incidentAt!)+minute*60000)
    assert.match(alert(14)!,/Acknowledge in 1 min/)
    assert.match(alert(15)!,/overdue/)
    assert.match(alert(15)!,/Kim to cover/)
    apply({type:'acknowledge',...target(1043),reason},admin)
    assert.match(alert(29)!,/Acknowledged/)
    assert.match(alert(30)!,/Escalation due · Rob and Kim/)
    assert.equal(row(1043).status,'failed')
    assert.throws(()=>apply({type:'acknowledge',...target(1043),reason}),ShadowConflict)
  })
})
