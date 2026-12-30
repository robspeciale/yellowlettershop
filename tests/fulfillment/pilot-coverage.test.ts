import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import { backupView } from '@/lib/fulfillment/pilot-coverage'
import { currentTarget,incidentReminder,type Action,type Reviewer } from '@/lib/fulfillment/shadow-contract'
import { startShadow,updateShadow,ShadowConflict,ShadowDenied } from '@/lib/fulfillment/shadow-review'
import { fictionalEvidence } from './shadow-data.fixture'

const backup:Reviewer={role:'backup',actor:'staff-111111111111'}
const owner:Reviewer={role:'super_admin',actor:'staff-222222222222'}
const reason='Fictional confidential note'
function desk() {
  const {data,fingerprint:evidence,startedAt}=fictionalEvidence()
  let state=startShadow(data,evidence,startedAt)
  const row=(job='YLS-1040')=>state.cases.find(item=>item.id===job)!
  const target=currentTarget(row())
  function save(action:Action,who=backup) {
    state=updateShadow(state,data,{version:state.version,evidence,action},who,startedAt)
    return state
  }
  return {target,row,save,read:()=>state}
}

describe('P0.8 incident coverage',()=>{
  it('limits the backup view to open incidents and excludes private fields and free text',()=>{
    const {read,save,target}=desk()
    save({type:'note',...target,reason})
    const output=backupView(read())
    assert.deepEqual(output.cases.map(c=>c.job),['YLS-1043','YLS-1040','YLS-1039','YLS-1037'])
    assert.equal(output.cases.find(c=>c.job===target.job)?.history.length,1)
    assert.doesNotMatch(JSON.stringify(output),/confidential|staff-|originalSha256|draftHash|rulesVersion|images|budget|validation/)
    assert.equal(read().events[0].details,reason)
  })
  it('measures escalation from detection and retains the pause after acknowledgment or escalation',()=>{
    const {row,target,save,read}=desk()
    const time=Date.parse(row().incidentAt!)
    assert.match(incidentReminder(row(),time+899999)!,/1 min/)
    assert.match(incidentReminder(row(),time+900000)!,/Kim/)
    save({type:'pause',reason},owner)
    save({type:'hold',reason,...target})
    save({type:'acknowledge',reason,...target})
    assert.match(incidentReminder(row(),time+1799999)!,/1 min/)
    assert.match(incidentReminder(row(),time+1800000)!,/Escalation due/)
    save({type:'escalate',reason,...target})
    assert.match(incidentReminder(row(),time+1800000)!,/No message sent/)
    assert.equal(row().hold,reason)
    assert.equal(read().paused,true)
    assert.equal(row().incidentAt,new Date(time).toISOString())
    for (const type of ['acknowledge','escalate','hold'] as const)
      assert.throws(()=>save({type,...target,reason}),ShadowConflict)
    assert.equal(read().events.length,4)
  })
  it('denies global changes, arbitrary jobs, approvals, financial exceptions and reopening',()=>{
    const {row,save,target,read}=desk()
    const ordinary=currentTarget(row('YLS-1046'))
    const forbidden:Action[]=[
      {type:'pause',reason},{type:'resume',reason},{type:'rules',rules:read().rules,reason},
      {type:'simulateValidation',scenario:'small'},{type:'clearHold',...target,reason},
      {type:'reconcile',...target,reason},{type:'review',...ordinary,reason},
      {type:'request',...target,reason,draftHash:row().revisions[0].draftHash},
      {type:'edit',...target,draft:reason,changesContent:false},
      {type:'receive',...target},{type:'compare',...target},
      ...(['note','acknowledge','escalate','hold'] as const).map(type=>({type,...ordinary,reason})),
    ]
    for(const action of forbidden) assert.throws(()=>save(action),ShadowDenied)
    assert.equal(read().version,0)
    assert.throws(()=>save({type:'acknowledge',...target,revision:99,reason}),ShadowConflict)
  })
  it('allows the owner to reconcile a receipt and removes the resolved case from backup access',()=>{
    const {save,read,target}=desk()
    save({type:'note',...target,reason})
    save({type:'reconcile',...target,reason},owner)
    assert.ok(!backupView(read()).cases.some(c=>c.job===target.job))
    assert.throws(()=>save({type:'note',...target,reason}),ShadowDenied)
  })
})
