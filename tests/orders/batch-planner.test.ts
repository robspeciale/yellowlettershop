import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import { defaultBatchPolicy, quoteBatch, type BatchSelection } from '@/lib/orders/batch-policy'
import { fictionalBatchCalendar, projectBatchDeadline } from '@/lib/orders/batch-deadline'
import {
  batchMetrics, customerBatchStatus, demoBatchOrder, planBatches, type BatchOrder,
} from '@/lib/orders/batch-planner'

const now='2027-01-08T14:00:00Z'
const later='2027-01-08T16:00:00Z'
const earlier='2027-01-08T13:00:00Z'
const selection:BatchSelection = {
  format:'letter',stock:'canary',finishing:'quarter fold',method:'indicia',
  tracking:'shared',mailClass:'first_class',quantity:125,service:'economy',
}
function order(ref:string,change:Partial<BatchSelection>={}) {
  const sample=demoBatchOrder('SIM-'+ref,{...selection,...change})
  if (quoteBatch(sample.selection).service==='economy') {
    sample.economyReviewAt='2027-01-15T05:00:00Z'
    sample.economyDecisionAt='2027-01-18T05:00:00Z'
  }
  return sample
}
const a=order('A')
const b=order('B')
const guarantee={...order('C',{service:'guaranteed'}),latestReleaseAt:later}

describe('Fictional YLS production planning',()=>{
  it('combines compatible small and large orders before submission in each class',()=>{
    for(const mailClass of ['first_class','standard'] as const) {
      const primary=order('A',{mailClass})
      for(const quantity of [125,375,500]) {
        const other=order('B',{mailClass,quantity,tracking:'none'})
        const result=planBatches([other,primary],now)
        assert.equal(result.groups.length,1)
        const [group]=result.groups
        assert.deepEqual(group.ids,['SIM-A','SIM-B'])
        assert.equal(group.quantity,quantity+125)
        assert.equal(group.commingleCandidate,mailClass==='standard')
        assert.equal(group.postalTargetMet,mailClass==='standard' || quantity>=375)
        assert(group.printThresholdMet && group.postalReviewRequired)
        assert(result.rows.every(row=>row.status==='scheduled'))
        assert.equal(result.liveRelease,false)
      }
    }
  })

  it('keeps incompatible orders separate without converting Economy to paid service',()=>{
    for (const change of [
      {mailClass:'standard'},{format:'5x7'},{method:'stamp'},{stock:'white'},{finishing:'tri-fold'},
    ] as const) {
      const result=planBatches([a,order('B',change)],now)
      assert.equal(result.groups.length,0)
      assert(result.rows.every(row=>row.status==='waiting'))
    }
    for (const constraint of [{product:'SIM-CHECK'}, {envelope:'SIM-A7'}, {printMode:'4/1'}] as const) {
      assert.equal(planBatches([a,{...b,...constraint}],now).groups.length,0)
    }
    const waiting=planBatches([a,order('B',{quantity:124})],now)
    assert.equal(waiting.groups.length,0)
    assert(waiting.rows.every(row=>row.status==='waiting'))
    assert.equal(quoteBatch(a.selection).feeCents,0)
  })

  it('alerts Rob for unmatched Economy orders on day six while still allowing compatible matches',()=>{
    const before='2027-01-04T04:59:59.999Z'
    const cutoff='2027-01-04T05:00:00.000Z'
    const clock=projectBatchDeadline({service:'economy',calendar:fictionalBatchCalendar,now:before,
      proofApprovedAt:'2026-12-24T14:00:00Z',captureConfirmedAt:'2026-12-24T15:00:00Z'})
    assert.equal(clock.reviewAt,cutoff)
    assert.equal(clock.decisionAt,'2027-01-05T05:00:00.000Z')
    const eligible={...a,economyReviewAt:clock.reviewAt,economyDecisionAt:clock.decisionAt}
    assert.deepEqual(planBatches([eligible],before).alerts,[])
    for (const at of [cutoff,'2027-01-05T04:59:59.999Z']) {
      const plan=planBatches([eligible],at)
      assert.equal(plan.rows[0].status,'waiting')
      assert.equal(plan.groups.length,0)
      assert.equal(plan.liveRelease,false)
      assert.equal(plan.alerts.length,1)
      assert.match(plan.alerts[0],/Rob.*unmatched Economy/)
      assert.equal(quoteBatch(eligible.selection).feeCents,0)
      const matched=planBatches([eligible,b],at)
      assert.deepEqual(matched.alerts,[])
      assert.deepEqual(matched.groups[0].ids,[a.id,b.id])
    }
  })

  it('keeps matching without a reply at check-in, weeks later and beyond a year',()=>{
    const waiting={...a,economyReviewAt:'2027-01-04T05:00:00Z',economyDecisionAt:'2027-01-05T05:00:00Z'}
    for (const at of [waiting.economyDecisionAt,now,'2027-02-02T05:00:00Z','2028-05-01T05:00:00Z']) {
      const solo=planBatches([waiting],at)
      assert.equal(solo.rows[0].status,'waiting')
      assert.deepEqual(solo.alerts,[])
      assert.equal(solo.groups.length,0)
      for (const orders of [[waiting,b],[b,waiting]]) {
        const plan=planBatches(orders,at)
        assert.deepEqual(plan.groups.map(group=>group.ids),[[a.id,b.id]])
        assert(plan.rows.every(row=>row.status==='scheduled'))
        assert.deepEqual(plan.alerts,[])
        assert.equal(plan.liveRelease,false)
        assert.deepEqual(planBatches(orders,at),plan)
      }
      assert.equal(quoteBatch(waiting.selection).feeCents,0)
    }
    const tooEarly=planBatches([{...waiting,earliestReleaseAt:later},b],now)
    assert(tooEarly.rows.every(row=>row.status==='waiting'))
    const withPriority=planBatches([waiting,guarantee],now)
    assert.deepEqual(withPriority.groups.map(group=>group.ids),[[a.id,guarantee.id]])
    assert.equal(withPriority.groups[0].latestReleaseAt,guarantee.latestReleaseAt)
    assert.throws(()=>planBatches([{...a,economyDecisionAt:'2027-02-30T05:00:00Z'}],now))
    for (const change of [{captureConfirmed:false},{proofApproved:false},{mappingVerified:false},
      {latestReleaseAt:earlier},{revision:2},{writtenApproved:true},{portalApproved:true}]) {
      const plan=planBatches([{...waiting,...change},b],now)
      assert.equal(plan.rows.find(row=>row.id===a.id)?.status,'held')
      assert.equal(plan.groups.length,0)
    }
    const stale=planBatches([a,b],now,{...defaultBatchPolicy,economyDays:8})
    assert(stale.rows.every(row=>row.status==='held'))
  })

  it('holds incomplete or reversed Economy dates even beside a compatible order',()=>{
    for (const dates of [{economyReviewAt:null},{economyDecisionAt:undefined},
      {economyReviewAt:b.economyDecisionAt,economyDecisionAt:b.economyReviewAt}]) {
      const plan=planBatches([a,{...b,...dates}],now)
      assert.equal(plan.groups.length,0)
      assert.equal(plan.rows.find(r=>r.id===b.id)?.status,'held')
      assert.equal(plan.rows.find(r=>r.id===a.id)?.status,'waiting')
      assert.match(plan.alerts[0],/verify the Economy review and check-in dates/)
    }
  })

  it('keeps matching when review and check-in coincide on day one',()=>{
    const policy={...defaultBatchPolicy,economyDays:1}
    const clock=projectBatchDeadline({service:'economy',calendar:fictionalBatchCalendar,now,
      proofApprovedAt:earlier,captureConfirmedAt:now,economyDays:policy.economyDays})
    const due={...demoBatchOrder(a.id,a.selection,policy),
      economyReviewAt:clock.reviewAt,economyDecisionAt:clock.decisionAt}
    const large=demoBatchOrder(b.id,{...b.selection,quantity:500},policy)
    const result=planBatches([due,large],now,policy)
    assert.equal(result.rows.find(row=>row.id===due.id)?.status,'scheduled')
    assert.deepEqual(result.groups.map(group=>group.ids),[[due.id,large.id]])
    assert.deepEqual(result.alerts,[])
  })

  it('keeps Forever and isolated tracking individual for every size and handles multiple exclusions once',()=>{
    const orders=[
      order('D',{method:'forever'}),order('E',{tracking:'isolated'}),
      order('F',{tracking:'isolated',method:'forever'}),order('G',{tracking:'isolated',quantity:700}),
    ]
    const result=planBatches(orders,now)
    assert.equal(result.groups.length,orders.length)
    assert(result.groups.every(group=>group.ids.length===1 && !group.commingleCandidate))
    assert.deepEqual(orders.map(item=>quoteBatch(item.selection).feeCents),[5000,5000,5000,0])
    const blocked=order('D',{method:'forever',mailClass:'standard'})
    assert.equal(planBatches([blocked],now).rows[0].status,'held')
  })

  it('protects the earliest deadline and never waits for future matches to process guaranteed work',()=>{
    const single=planBatches([guarantee],now)
    assert.equal(single.rows[0].status,'scheduled')
    assert.equal(single.groups[0].quantity,125)
    assert(single.alerts.some(text=>text.includes('Rob')))
    const due={...guarantee,id:'SIM-D',latestReleaseAt:now}
    const result=planBatches([guarantee,due,a],now)
    assert.equal(result.groups[0].latestReleaseAt,now)
    const future=planBatches([due,{...a,earliestReleaseAt:later}],now)
    assert.deepEqual(future.groups[0].ids,['SIM-D'])
    assert.equal(future.rows.find(r=>r.id===a.id)?.status,'waiting')
    const noMapping=planBatches([{...guarantee,mappingVerified:false},a],now)
    assert.deepEqual(noMapping.groups[0].ids,[guarantee.id])
    assert.equal(noMapping.rows.find(r=>r.id===a.id)?.status,'waiting')
    const oversized=planBatches([guarantee,order('E',{quantity:1_000_000})],now)
    assert.deepEqual(oversized.groups.map(group=>group.ids),[[guarantee.id],['SIM-E']])
    for(const change of [{latestReleaseAt:null},{latestReleaseAt:earlier},{latestReleaseAt:now,earliestReleaseAt:later}]) {
      const missed=planBatches([{...guarantee,...change}],now)
      assert.equal(missed.groups.length,0)
      assert.equal(missed.rows[0].status,'held')
      assert(missed.alerts.length)
    }
  })

  it('holds stale quotes, missing consent, duplicate references and incomplete proof, payment or mapping evidence',()=>{
    for (const invalid of [
      order('B',{service:null}),{...b,selection:{...b.selection,quantity:1250}},
      {...b,selection:{...b.selection,method:'forever'} as BatchSelection},
      {...b,revision:2},{...b,captureConfirmed:false},{...b,proofApproved:false},
      {...b,mappingVerified:false},{...b,quoteSignature:''},{...b,writtenApproved:true},{...b,portalApproved:true},
    ]) {
      const result=planBatches([a,invalid],now)
      assert.equal(result.groups.length,0)
      assert.equal(result.rows.find(row=>row.id===b.id)?.status,'held')
      assert.equal(result.liveRelease,false)
    }
    const duplicate=planBatches([a,a],now)
    assert.equal(duplicate.groups.length,0)
    assert(duplicate.rows.every(row=>row.status==='held'))
    const changed=planBatches([a,b],now,{...defaultBatchPolicy,feeCents:9000})
    assert(changed.rows.every(row=>row.status==='held'))
    assert.throws(()=>planBatches([a], 'not a date'))
  })

  it('shows only the authorized customer quantity, status and tracking across a joint print run',()=>{
    const scope={tenant:a.tenant,customer:a.customer}
    const other={...b,tenant:'SIM-OTHER'}
    const {rows}=planBatches([a,other],now)
    const own=rows.find(row=>row.id===a.id)!
    assert.deepEqual(customerBatchStatus(scope,a,own),{
      id:a.id,quantity:125,status:'scheduled',tracking:null,
    })
    assert.equal(customerBatchStatus(scope,a,rows.find(row=>row.id===other.id)!),null)
    assert.equal(customerBatchStatus({...scope,tenant:other.tenant},a,own),null)
    assert.equal(customerBatchStatus({...scope,customer:other.customer},a,own),null)
    assert.equal(customerBatchStatus(scope,{...a,revision:2},own),null)
    assert.equal(customerBatchStatus(scope,{...a,selection:{...a.selection,quantity:500}},own),null)
    for (const stage of ['printing','mailed'] as const) {
      const updated:BatchOrder={...a,stage,writtenApproved:true,portalApproved:true}
      const plan=planBatches([updated],now)
      assert.equal(plan.groups.length,0)
      assert.deepEqual(customerBatchStatus(scope,updated,plan.rows[0]),{
        id:a.id,quantity:125,status:stage,tracking:stage==='mailed'?'TRACK-SIM-A':null,
      })
      for (const flag of ['writtenApproved','portalApproved','proofApproved','captureConfirmed']) {
        assert.equal(planBatches([{...updated,[flag]:false}],now).rows[0].status,'held')
      }
    }
  })

  it('accounts for explicit simulated costs once per group and alerts Rob to losses',()=>{
    const separate=order('D',{tracking:'isolated'})
    const {groups}=planBatches([a,b,separate],now)
    const shared={ids:[b.id,a.id],revenueCents:14000,standaloneCents:13000,actualCents:10800}
    const solo={ids:[separate.id],revenueCents:6400,standaloneCents:6700,actualCents:6700}
    const result=batchMetrics(groups,[solo,shared])
    assert.deepEqual([result.orders,result.batchedOrders,result.groups,result.unbatchedCents],[3,2,2,6700])
    assert.deepEqual([result.savingsCents,result.marginCents,result.losses],[2200,2900,1])
    assert.match(result.alerts[0],/Rob.*SIM-D/)
    assert.throws(()=>batchMetrics(groups,[solo]))
    assert.throws(()=>batchMetrics(groups,[solo,solo]))
    assert.throws(()=>batchMetrics(groups,[solo,{...shared,actualCents:1.5}]))
    assert.throws(()=>batchMetrics(groups,[solo,{...shared,ids:[a.id,a.id]}]))
    assert.throws(()=>batchMetrics([groups[0],groups[0]],[shared,shared]))
  })
})
