import { strict as assert } from 'node:assert'
import { describe,it } from 'mocha'
import { demoBatchOrder, planBatches, type BatchOrder } from '@/lib/orders/batch-planner'
import { type BatchSelection } from '@/lib/orders/batch-policy'
import { prepareQueue, smartOrder, type SmartOrder } from '@/lib/orders/smart-ready'

const queued='2026-12-24T15:00:00Z'
const now='2026-12-24T16:00:00Z'
const later='2027-01-14T15:00:00Z'
function sample(id:string,quantity=100,selection:Partial<BatchSelection>={},flags:Partial<BatchOrder>={}) {
  const order=demoBatchOrder('SIM-'+id,{
    quantity,method:'indicia',tracking:'none',stock:'100# dull',finishing:'4/4',
    format:'4x6',mailClass:'standard',service:quantity<250?'economy':null,...selection,
  })
  return smartOrder({...order,...flags},queued)
}
function assertHeld(item:SmartOrder, at=now) {
  const view=prepareQueue([item],at)
  assert.deepEqual(view.ready,[])
  assert.deepEqual(view.forecast,[])
  assert.deepEqual(view.held.map(row=>row.id),[item.order.id])
  assert(view.alerts.some(alert=>alert.includes(view.held[0].reason)))
}

describe('Smart Batch Planner order readiness',()=>{
  it('separates unpaid, authorized, unapproved, unvalidated and future orders without counting forecasts',()=>{
    const pending={captureConfirmed:false}
    const a=sample('A',110)
    const b=sample('B',60)
    const c=sample('C',95,{},pending)
    const incoming=[
      a,b,c,{...sample('D',110,{},pending),payment:'authorized' as const},
      sample('E',75,{},{...pending,proofApproved:false}),
      {...sample('F',500),validated:null,final:null},
      sample('G',1500,{},{earliestReleaseAt:later}),
    ]
    const view=prepareQueue(incoming,now)
    assert.deepEqual(view.forecast.map(row=>row.id),['SIM-C','SIM-D','SIM-E','SIM-F','SIM-G'])
    assert.match(view.forecast[1].reason,/authorization/)
    assert.match(view.forecast[2].reason,/proof/)
    assert.deepEqual(view.ready,[a,b])
    assert.equal(view.ready.reduce((sum,row)=>sum+row.final!,0),170)
    assert.deepEqual(planBatches(view.ready.map(row=>row.order),now).groups,[])
    const paid=smartOrder({...c.order,captureConfirmed:true},now)
    const updated=prepareQueue([a,b,paid],now)
    assert.equal(planBatches(updated.ready.map(row=>row.order),now).groups[0].quantity,265)
    assert.deepEqual(prepareQueue(incoming.reverse(),now),view)
  })

  it('projects integer loss before validation only, and uses exact counts after exclusions',()=>{
    const input=[294,295,588,589].map(n=>({...sample(String(n),n),validated:null,final:null}))
    assert.deepEqual(prepareQueue(input,now).forecast.map(({min,max})=>[min,max]),
      [[249,279],[250,280],[499,558],[500,559]])
    const ready={...sample('A',250),submitted:295,validated:260}
    const validating={...sample('B',500),submitted:589,final:null}
    const view=prepareQueue([ready,validating],now)
    assert.deepEqual(view.ready,[ready])
    assert.deepEqual([view.forecast[0].min,view.forecast[0].max],[500,500])
    assert.deepEqual(prepareQueue([sample('C',1)],now).ready.map(row=>row.final),[1])
  })

  it('holds stale counts, stale approvals, incomplete mapping and unsupported production work',()=>{
    const item=sample('A')
    for (const change of [
      {validated:0},{submitted:99},{submitted:100.5},{validated:90},{validated:null},
      {final:99},{final:101},{final:0},{validationCents:-1},{processingCents:NaN},
    ]) assertHeld({...item,...change})
    for (const change of [
      {revision:2},{revision:2,approvedRevision:2},{quoteSignature:'stale'},
      {mappingVerified:false},{customer:'SIM-OTHER'},{writtenApproved:true},{portalApproved:true},
      {economyReviewAt:null},{economyDecisionAt:queued},
    ]) assertHeld({...item,order:{...item.order,...change}})
    assertHeld(sample('B',125,{format:'letter'}))
    assertHeld(sample('C',250,{format:'5x7'}))
    assertHeld(sample('D',125,{service:null}))
    assertHeld(sample('E',125,{method:'forever'}))
  })

  it('excludes cancelled, reserved and in-production work, ignores foreign references before deduplication',()=>{
    const a=sample('A')
    const foreign=sample('X',200,{},{tenant:'SIM-FOREIGN'})
    const input=[
      foreign,{...foreign,order:{...foreign.order,id:a.order.id}},a,
      {...sample('C'),cancelled:true},{...sample('B'),reserved:true},
      sample('D',100,{},{stage:'printing'}),sample('E',100,{},{stage:'mailed'}),
    ]
    const view=prepareQueue(input,now)
    assert.deepEqual(view,{ready:[a],excluded:['SIM-B','SIM-C','SIM-D','SIM-E'],forecast:[],held:[],alerts:[]})
    assert.deepEqual(prepareQueue(input.reverse(),now),view)
  })

  it('counts exact replays once, holds conflicting revisions and reused Stripe receipts',()=>{
    const a=sample('A')
    assert.deepEqual(prepareQueue([a,structuredClone(a)],now).ready,[a])
    const b=sample('B')
    const c={...sample('C'),receipt:b.receipt}
    const incoming=[a,b,{...a,reserved:true},c,{...c,revenueCents:-1}]
    const view=prepareQueue(incoming,now)
    assert.deepEqual(view.held.map(i=>i.id),['SIM-A','SIM-B','SIM-C'])
    assert.deepEqual(view.ready,[])
    assert.deepEqual(prepareQueue(incoming.reverse(),now),view)
  })

  it('blocks uncertain, missing, premature, late and mismatched payment evidence',()=>{
    const paid=sample('A')
    assertHeld({...paid,payment:'uncertain'})
    assertHeld({...paid,payment:'unpaid'})
    assertHeld({...paid,receipt:null})
    assertHeld({...paid,proofApprovedAt:now})
    assertHeld({...paid,captureConfirmedAt:later})
    assertHeld({...paid,holdExpiresAt:null})
    assertHeld({...paid,holdExpiresAt:'2026-12-24T19:00:00Z'})
    assertHeld({...paid,capturedCents:paid.revenueCents-1})
    assertHeld({...paid,order:{...paid.order,proofApproved:false}})
    const authorized={...sample('B',150,{},{captureConfirmed:false}),payment:'authorized' as const}
    assertHeld({...authorized,validatedAt:later},later)
    assertHeld({...authorized,holdExpiresAt:'2026-12-24T20:00:00Z'})
    assert.equal(prepareQueue([{...authorized,holdExpiresAt:'2026-12-24T20:00:00.001Z'}],now).forecast.length,1)
  })

  it('allows a timely capture to finish after the initiation cutoff and strictly before expiry',()=>{
    const paid={...sample('A'),holdExpiresAt:'2026-12-24T19:30:00Z',
      captureStartedAt:'2026-12-24T15:29:59.999Z',captureConfirmedAt:'2026-12-24T19:29:59.999Z'}
    const review='2026-12-24T20:00:00Z'
    assert.deepEqual(prepareQueue([paid],review).ready,[paid])
    assertHeld({...paid,captureStartedAt:null},review)
    assertHeld({...paid,captureStartedAt:'2026-12-24T15:30:00Z'},review)
    assertHeld({...paid,captureConfirmedAt:paid.holdExpiresAt},review)
    assertHeld({...paid,captureConfirmedAt:queued},review)
  })

  it('holds stale or undated validation through the exact 24-hour boundary',()=>{
    const a=sample('A')
    const before='2026-12-25T14:59:59.999Z'
    assert.deepEqual(prepareQueue([a],before).ready,[a])
    assertHeld(a,'2026-12-25T15:00:00Z')
    for (const change of [{validationRevision:2},{validatedAt:null},{validatedAt:later}]) {
      assertHeld({...a,...change})
    }
  })

  it('keeps a confirmed capture through 21 days of silence, then rechecks the list without charging again',()=>{
    const a=sample('A')
    assert.equal(a.revenueCents,12500)
    const before=structuredClone(a)
    for(const at of [later,'2028-01-14T15:00:00Z']) {
      assertHeld(a,at)
      const refreshed={...a,validatedAt:at}
      const view=prepareQueue([refreshed],at)
      assert.deepEqual(view.ready,[refreshed])
      assert.equal(planBatches(view.ready.map(item=>item.order),at).rows[0].status,'waiting')
    }
    assert.deepEqual(before,a)
  })

  it('preserves Priority cutoffs and one fee, including holiday timing and stricter scheduling limits',()=>{
    const p=sample('P',100,{service:'guaranteed'})
    assert.equal(p.order.latestReleaseAt,'2026-12-28T19:00:00.000Z')
    assert.equal(p.revenueCents,17500)
    const current={...p,validatedAt:p.order.latestReleaseAt}
    const cutoff=prepareQueue([current],p.order.latestReleaseAt!)
    assert.deepEqual(cutoff.ready,[current])
    assert(cutoff.alerts.some(text=>text.includes('cutoff')))
    assertHeld(current,'2026-12-28T19:00:00.001Z')
    assert.match(prepareQueue([p],later).held[0].reason,/Release window missed.*Rob/)
    for (const latestReleaseAt of [null,queued,later]) assertHeld({...p,order:{...p.order,latestReleaseAt}})
    const earlier={...p,order:{...p.order,latestReleaseAt:now}}
    assert.deepEqual(prepareQueue([earlier],now).ready,[earlier])
    const individual=sample('I',100,{mailClass:'first_class',method:'forever',tracking:'isolated'})
    assert.equal(prepareQueue([individual],now).ready[0].revenueCents,17500)
    assert.equal(sample('L',250,{tracking:'isolated'}).revenueCents,31250)
  })
})
