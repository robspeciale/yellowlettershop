import { strict as assert } from 'node:assert'
import { describe,it } from 'mocha'
import { commandSchema,type Scenario,type Reviewer } from '@/lib/fulfillment/shadow-contract'
import { ShadowDenied,startShadow,updateShadow } from '@/lib/fulfillment/shadow-review'
import { budgetView } from '@/lib/fulfillment/shadow-validation'
import { fictionalEvidence } from './shadow-data.fixture'

const {data,fingerprint:evidence,startedAt}=fictionalEvidence()
function exercise(){
  let state=startShadow(data,evidence,startedAt)
  const run=(scenario:Scenario,role:Reviewer['role']='super_admin')=>{
    const command=commandSchema.parse({version:state.version,evidence,action:{type:'simulateValidation',scenario}})
    state=updateShadow(state,data,command,{role,actor:'staff-000000000000'},startedAt)
    return state.events.at(-1)!
  }
  return {run,read:()=>budgetView(state)}
}

describe('Validation budget in the fictional dashboard',()=>{
  it('uses only server-owned drafts and never accepts prices, eligibility or permission in the payload',()=>{
    for(const extra of [{costCents:0},{submitted:2},{role:'super_admin'},{eligibleReuse:true},{scenario:'activate'}])
      assert.equal(commandSchema.safeParse({version:0,evidence,action:{type:'simulateValidation',scenario:'small',...extra}}).success,false)
    const {run,read}=exercise()
    for(const role of ['admin','backup'] as const) assert.throws(()=>run('small',role),ShadowDenied)
    assert.equal(read().batches,0)
  })
  it('counts one check per draft across revisions and refuses a sixth even with money left',()=>{
    const {run,read}=exercise()
    run('small')
    run('threshold')
    assert.match(run('threshold').details!,/replay/)
    assert.match(run('revised').details!,/blocked/)
    run('normal')
    run('large')
    run('maximum')
    assert.equal(read().spentCents,1900)
    assert.match(run('loss').details!,/blocked/)
    assert.match(run('reuse').details!,/reused/)
    assert.equal(read().batches,5)
    assert.ok(read().results.every(result=>result.feeCents===0 && result.creditCents===0))
  })
  it('freezes new batches at an unknown receipt, then stops exactly at the cap',()=>{
    const {run,read}=exercise()
    assert.match(run('receipt').details!,/blocked/)
    run('lost')
    assert.equal(read().unresolved,true)
    assert.match(run('normal').details!,/blocked/)
    run('receipt')
    assert.equal(read().unresolved,false)
    for(const choice of ['threshold','normal','large','extra'] as const) run(choice)
    assert.equal(read().remainingCents,0)
    assert.equal(read().batches,5)
    assert.match(run('small').details!,/blocked/)
  })
  it('requires review for an estimated loss',()=>{
    const {run,read}=exercise()
    run('loss')
    assert.ok(read().results[0].manualReview)
    assert.equal(read().spentCents,100)
  })
})
