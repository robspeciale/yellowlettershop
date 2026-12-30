import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import { changeBatchPolicy, defaultBatchPolicy, quoteBatch, type BatchSelection } from '@/lib/orders/batch-policy'
import { batchTargets, postcardPrintCents } from '@/lib/orders/batch-planner'

const input:BatchSelection = {
  format:'letter',stock:'Canary on ivory A6',finishing:'Quarter fold',
  method:'indicia',tracking:'none',mailClass:'first_class',quantity:199,service:null,
}

describe('Fictional YLS small-order terms',()=>{
  it('requires an explicit choice on every eligible small order and suppresses the charge at 250',()=>{
    for (const format of ['letter','4x6','5x7','6x9','6x11'] as const) {
      for (const quantity of [1,199,200,249,250,499,500]) {
        const selection={...input,quantity,format}
        const first=quoteBatch(selection)
        assert.equal(first.service,quantity<250?'choose':'regular')
        assert.equal(first.feeCents,quantity<250?null:0)
        const economy=quoteBatch({...selection,service:'economy'})
        assert.equal(economy.feeCents,0)
        const guarantee=quoteBatch({...selection,service:'guaranteed'})
        assert.equal(guarantee.feeCents,quantity<250?5000:0)
        if (quantity<250) {
          assert.match(first.reason,/Economy at no extra cost or Priority for \$50/)
          assert.match(economy.reason,/no small-order fee/)
          assert.match(economy.timing,/business day 7.*check in.*remind you weekly/)
          assert.match(economy.timing,/Matching continues indefinitely without a reply/)
          assert.match(economy.timing,/keep waiting for free, upgrade to Priority for \$50 or cancel for a full refund/)
          assert.match(economy.timing,/no guaranteed mailing date/)
          assert.doesNotMatch(economy.timing,/deadline|pause|up to/)
          assert.match(guarantee.reason,/Priority adds one \$50/)
          assert.match(guarantee.timing,/mailing within three business days after proof approval and confirmed payment/)
          assert.match(guarantee.timing,/simulation.*cutoff/)
          assert(first.timing.includes(economy.timing) && first.timing.includes(guarantee.timing))
        }
      }
    }
  })

  it('accepts only verified administrator changes to the first check-in and refreshes terms',()=>{
    const selected={...input,service:'economy'} as const
    const admin={role:'admin',verified:true}
    const proposed={...defaultBatchPolicy,economyDays:8,feeCents:2250}
    assert.equal(changeBatchPolicy({...admin,verified:false},proposed),null)
    assert.equal(changeBatchPolicy({...admin,role:'owner'},proposed),null)
    for (const economyDays of [undefined,null,0,-1,31,7.5,Infinity,'7']) {
      assert.equal(changeBatchPolicy(admin,{...proposed,economyDays}),null)
    }
    for (const economyDays of [1,8,30]) {
      const policy=changeBatchPolicy(admin,{...proposed,economyDays})
      assert(policy && Object.isFrozen(policy))
      const revised=quoteBatch(selected,policy)
      assert(revised.timing.includes('business day '+economyDays+', we’ll check in'))
      assert.match(revised.timing,/upgrade to Priority for \$22\.50/)
      assert.notEqual(revised.signature,quoteBatch(selected,{...policy,economyDays:7}).signature)
      assert.equal(revised.feeCents,0)
    }
    assert.equal(defaultBatchPolicy.economyDays,7)
  })

  it('charges once for overlapping exclusions and never excludes scoped tracking by default',()=>{
    assert.equal(quoteBatch({...input,tracking:'shared'}).eligible,true)
    for (const quantity of [199,200,249,250,499,500]) {
      const both=quoteBatch({...input,quantity,method:'forever',tracking:'isolated',service:'economy'})
      assert.equal(both.service,'individual')
      assert.equal(both.exclusions.length,2)
      assert.equal(both.eligible,false)
      assert.equal(both.feeCents,quantity<250?5000:0)
      if (quantity<250) assert.match(both.reason,/individual processing. A \$50 small-order fee/)
    }
    assert(quoteBatch({...input,mailClass:'standard',method:'forever'}).blockedReason)
  })

  it('keeps count targets, customer fee and supplier print floor independent',()=>{
    for (const quantity of [199,200,249,250,499,500]) {
      const standard=batchTargets({...input,mailClass:'standard'},quantity)
      assert.equal(standard.printThresholdMet,quantity>=250)
      assert.equal(standard.postalTargetMet,quantity>=200)
      assert(standard.commingleCandidate && standard.letterThresholdProvisional && standard.postalReviewRequired)
      const first=batchTargets({...input,format:'4x6'},quantity)
      assert.equal(first.printThresholdMet,quantity>=250)
      assert.equal(first.postalTargetMet,quantity>=500)
      assert(!first.commingleCandidate && !first.letterThresholdProvisional && first.postalReviewRequired)
    }
    assert.equal(postcardPrintCents('4x6',200),5000)
    assert.equal(postcardPrintCents('4x6',249),5000)
    assert.equal(postcardPrintCents('4x6',250),3375)
    assert.equal(postcardPrintCents('letter',200),null)
  })

  it('limits policy proposals to simulated platform staff and invalidates changed selections',()=>{
    const edited={...defaultBatchPolicy,threshold:200,feeCents:2250,allowSharedTracking:false,
      firstClassTarget:600,standardTarget:220,batchStandard:false,allowStamped:false}
    for (const role of ['member','owner','customer','']) {
      assert.equal(changeBatchPolicy({role,verified:true},edited),null)
    }
    assert.equal(changeBatchPolicy({role:'admin',verified:false},edited),null)
    const admin={role:'super_admin',verified:true}
    for (const invalid of [{feeCents:-1},{feeCents:1.2},{threshold:0},{requireForeverSolo:false},{standardTarget:Infinity},
      {actor:admin},{batchFirstClass:'false'},{firstClassTarget:0}]) {
      assert.equal(changeBatchPolicy(admin,{...edited,...invalid}),null)
    }
    for (const role of ['admin','super_admin']) {
      const policy=changeBatchPolicy({role,verified:true},edited)
      assert(policy)
      assert.equal(quoteBatch({...input,quantity:200,tracking:'isolated'},policy).feeCents,0)
      assert.equal(quoteBatch({...input,tracking:'shared'},policy).feeCents,2250)
      assert.equal(quoteBatch({...input,method:'stamp'},policy).eligible,false)
      assert.equal(batchTargets(input,500,policy).postalTargetMet,false)
      assert.equal(quoteBatch({...input,mailClass:'standard'},policy).eligible,false)
      assert.equal(batchTargets({...input,mailClass:'standard'},200,policy).commingleCandidate,true)
      assert.equal(postcardPrintCents('4x6',200),5000)
      assert.notEqual(quoteBatch(input).signature,quoteBatch(input,policy).signature)
      assert.notEqual(quoteBatch(input).signature,quoteBatch({...input,quantity:198}).signature)
      assert.equal(defaultBatchPolicy.feeCents,5000)
    }
  })

  it('rejects malformed quantities, missing stock and unexpected fields before quoting',()=>{
    for (const change of [{quantity:NaN},{quantity:1.5},{quantity:-1},{quantity:0},{quantity:1000001},
      {stock:' '},{finishing:''},{feeCents:0}]) assert.throws(()=>quoteBatch({...input,...change}))
  })
})
