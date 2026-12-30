import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import { fictionalBatchCalendar, projectBatchDeadline } from '@/lib/orders/batch-deadline'
import { customerBatchStatus, demoBatchOrder, planBatches, postcardPrintCents, type BatchOrder } from '@/lib/orders/batch-planner'
import { defaultBatchPolicy, quoteBatch, type BatchSelection } from '@/lib/orders/batch-policy'
import { dispatchControls } from '@/lib/orders/dispatch-controls'
import { applyEconomyAction, economyReview, initialEconomy, type EconomyInput } from '@/lib/orders/economy-choices'
import { groupPostage, type PostageList } from '@/lib/orders/postage-distribution'
import { simulatePresortEvidence } from '@/lib/orders/postage-presort'
import { reviewPostage } from '@/lib/orders/postage-review'

const paid={
  proofApprovedAt:'2026-12-29T14:00:00Z',captureConfirmedAt:'2026-12-29T15:00:00Z',
  holdExpiresAt:'2027-01-03T15:00:00Z',
}
const calendar=fictionalBatchCalendar
const day=86400000
const at=(n:number)=>new Date(Date.parse(paid.captureConfirmedAt)+n*day).toISOString()
const later='2027-01-22T15:00:00Z'
type Payment=Pick<EconomyInput,'proofApprovedAt'|'captureConfirmedAt'|'holdExpiresAt'>
type MailClass=BatchSelection['mailClass']

function sample(id:string,quantity:number,mailClass:MailClass,payment:Payment=paid) {
  const order=demoBatchOrder(id,{
    format:'4x6',mailClass,quantity,method:'indicia',stock:'100# dull cover',finishing:'4/4',
    tracking:'none',service:quantity<250?'economy':null,
  })
  order.customer='SIM-BUYER-'+id
  order.captureConfirmed=!!payment.captureConfirmedAt
  order.proofApproved=!!payment.proofApprovedAt
  const clock=projectBatchDeadline({...payment,calendar,now:later,service:'economy'})
  order.economyReviewAt=clock.reviewAt
  order.economyDecisionAt=clock.decisionAt
  return order
}

function waiting(mailClass:MailClass,elapsed:number) {
  const order=sample('SIM-A',100,mailClass)
  const quote=quoteBatch(order.selection)
  assert.deepEqual([quote.service,quote.feeCents],['economy',0])
  let state=initialEconomy
  const input:EconomyInput={...paid,order,calendar,policy:defaultBatchPolicy,
    now:paid.captureConfirmedAt,matched:false,revenueCents:12500,individualCostCents:11500}
  // Advance one full day at a time. No customer action or renewal occurs.
  for (let n=0;n<=elapsed;n++) {
    const now=at(n)
    const current={...input,now}
    const plan=planBatches([order],now)
    assert.equal(plan.rows[0].status,'waiting')
    assert.equal(plan.liveRelease,false)
    const view=economyReview(current,state)
    assert.equal(view.deadline.mayWait,true)
    assert.equal(view.deadline.decisionOn,'2027-01-07')
    assert.equal(view.status,n<9?'waiting':'decision')
    assert.deepEqual([view.feeCents,view.refundCents,view.liveRelease],[0,0,false])
    if (view.noticeKey) {
      const attempt={type:'record' as const,key:view.noticeKey}
      state=applyEconomyAction(current,state,attempt)
      assert.equal(applyEconomyAction(current,state,attempt),state)
    }
    if (n===21) {
      assert.equal(now,'2027-01-19T15:00:00.000Z')
      assert.equal(view.noticeKey,null)
      assert.equal(view.nextReminderAt,'2027-01-21T05:00:00.000Z')
    }
  }
  assert.deepEqual(state.history.map(h=>[h.kind,h.dueAt.slice(0,10)]),[
    ['early','2027-01-04'],['staff','2027-01-06'],['check-in','2027-01-07'],
    ['weekly','2027-01-14'],...(elapsed>=23?[['weekly','2027-01-21']]:[]),
  ])
  for (const message of state.history.slice(2)) {
    assert.match(message.text,/indefinitely.*don’t reply.*no charge.*\$50.00.*Priority.*full refund/)
  }
  assert.deepEqual([state.continuedAt,state.consent,state.cancellation,state.payment,state.waiver,state.matchedAt],
    [null,null,null,null,null,null])
  const future=economyReview({...input,now:'2031-01-21T15:00:00Z'},state)
  assert(future.deadline.mayWait && future.feeCents===0 && future.refundCents===0)
  return {input,state}
}

// Fictional piece references and ZIP fields only. Each customer list is scoped
// independently. A separate preparation sample verifies the combined job.
function pieces(ref:string,quantity:number,now:number) {
  const scope={tenant:'SIM-YLS',order:ref,revision:'R1'}
  const authority={...scope,canReview:true,consent:true,purpose:'postage' as const,now,mailAt:now+3600000}
  const list:PostageList={...scope,source:'fictional',approved:true,rows:[{kind:'header'}],results:[]}
  for (let i=0;i<quantity;i++) {
    const piece={recordId:ref+'-'+i,version:'V1'}
    list.rows.push({kind:'piece',decision:'mail',...piece})
    list.results.push({...scope,...piece,valid:true,validatedAt:now-60000,validUntil:now+day*2,
      standardized:{zip:'00100',plus4:String(i%20).padStart(4,'0')}})
  }
  // An old list or an overlong printing delay requires fresh evidence even
  // when the supplier's stated expiry extends beyond the proposed mailing.
  const stale=groupPostage({...authority,mailAt:now+day},list)
  assert(stale.status==='hold' && stale.issues.includes('stale-result'))
  const totals=groupPostage(authority,list)
  assert(totals.status==='ready')
  assert.deepEqual([totals.grouped,totals.headers,totals.excluded,totals.unresolved],[quantity,1,0,0])
  return {authority,list,scope,totals}
}

function qualification(orders:BatchOrder[],quantity:number,now:number) {
  const {mailClass}=orders[0].selection
  const lists=orders.map(o=>pieces(o.id,o.selection.quantity,now))
  const first=lists[0]
  const oldList={...first.list,results:first.list.results.map(r=>({...r,validatedAt:Date.parse(paid.captureConfirmedAt)}))}
  const stale=groupPostage(first.authority,oldList)
  assert(stale.status==='hold' && stale.issues.includes('stale-result') && stale.grouped===0)
  assert.equal(groupPostage(lists[0].authority,lists[1].list).status,'denied')
  assert.equal(lists.reduce((sum,l)=>sum+l.totals.grouped,0),quantity)
  const {authority,list,scope,totals}=pieces('SIM-PRODUCTION',quantity,now)
  const options={format:'4x6',mailClass,job:'SIM-RUN'}
  const unverified=reviewPostage(authority,list,options)
  assert(unverified.status!=='denied' && unverified.presort.status==='review')
  const receipt=simulatePresortEvidence({...scope,...options,format:'postcard_4x6',
    reference:'SIM-QUALIFIED',fingerprint:totals.fingerprint,quantity,checkedAt:now-1,
    validUntil:authority.mailAt+day,outcome:'qualified',service:mailClass==='standard'?'standard':'presort'})
  const checked=reviewPostage(authority,list,options,[receipt])
  assert(checked.status==='estimate' && checked.presort.status==='eligible')
  assert.equal(checked.estimate.print?.totalCents,mailClass==='standard'?3375:6750)
  assert.equal(checked.estimate.postage.maxCents,mailClass==='standard'?11675:24750)
  const other=reviewPostage(lists[0].authority,lists[0].list,options,[receipt])
  assert(other.status!=='denied' && other.presort.status==='review')
}

describe('100 fictional 4 x 6 Economy postcards without a customer reply',()=>{
  for (const mailClass of ['standard','first_class'] as const) {
    it('keeps '+mailClass+' matching after 21 elapsed days, checks both targets and stops reminders',()=>{
      const {input,state}=waiting(mailClass,23)
      const start={proofApprovedAt:'2027-01-22T13:00:00Z',captureConfirmedAt:'2027-01-22T14:00:00Z',
        holdExpiresAt:'2027-01-25T14:00:00Z'}
      const extra=mailClass==='standard'?[150]:[200,200]
      const orders=[input.order,...extra.map((count,i)=>sample('SIM-B'+i,count,mailClass,start))]
      const plan=planBatches(orders,later)
      assert.equal(plan.groups.length,1)
      const [run]=plan.groups
      assert.deepEqual(run.ids,orders.map(o=>o.id))
      assert.equal(run.quantity,mailClass==='standard'?250:500)
      assert(run.printThresholdMet && run.postalTargetMet && run.postalReviewRequired)
      assert.equal(postcardPrintCents('4x6',run.quantity),mailClass==='standard'?3375:6750)
      assert(plan.rows.every(row=>row.status==='scheduled'))
      assert.equal(plan.liveRelease,false)
      assert.equal(dispatchControls(null,'processing'),'disabled')
      qualification(orders,run.quantity,Date.parse(later))
      const scope={tenant:input.order.tenant,customer:input.order.customer}
      const row=plan.rows.find(r=>r.id===input.order.id)!
      assert.deepEqual(customerBatchStatus(scope,input.order,row),{id:'SIM-A',quantity:100,status:'scheduled',tracking:null})
      assert.equal(customerBatchStatus(scope,orders[1],plan.rows.find(r=>r.id===orders[1].id)!),null)
      const current={...input,now:later,matched:row.status==='scheduled'}
      const key=economyReview(current,state).matchKey
      assert(key)
      const done=applyEconomyAction(current,state,{type:'match',key})
      const after=economyReview({...input,now:'2027-02-04T15:00:00Z'},done)
      assert.equal(after.status,'matched')
      assert.deepEqual([after.notification,after.noticeKey,after.nextReminderAt,after.decisionKey],[null,null,null,null])
      assert.deepEqual([after.feeCents,after.refundCents,after.liveRelease],[0,0,false])
      assert.deepEqual(done.history,state.history)
      assert.equal(planBatches([{...input.order,stage:'printing'}],later).rows[0].status,'held')
    })
  }

  it('can match at exactly 504 hours without waiting for the following reminder',()=>{
    const {input,state}=waiting('standard',21)
    const now=at(21)
    const plan=planBatches([input.order,sample('SIM-B',150,'standard')],now)
    assert.equal(plan.groups[0].quantity,250)
    const review=economyReview({...input,now,matched:plan.rows[0].status==='scheduled'},state)
    assert.equal(review.status,'matched')
    assert.equal(review.noticeKey,null)
    assert.equal(review.nextReminderAt,null)
  })

  it('retains the order on expired or unconfirmed payment or missing proof, without a new charge or print',()=>{
    const companion=sample('SIM-C',150,'standard')
    for (const change of [{captureConfirmedAt:null},{captureConfirmedAt:paid.holdExpiresAt},
      {captureConfirmedAt:'2027-01-03T15:00:00.001Z'},{proofApprovedAt:null},
      {proofApprovedAt:'2027-01-03T11:00:00Z',captureConfirmedAt:'2027-01-03T12:00:00Z'}]) {
      const payment={...paid,...change}
      const order=sample('SIM-A',100,'standard',payment)
      const saved=JSON.stringify(order)
      const held=planBatches([order,companion],later)
      const row=held.rows.find(r=>r.id===order.id)!
      assert.equal(row.status,'held')
      assert.equal(held.groups.length,0)
      assert.equal(held.liveRelease,false)
      const review=economyReview({...payment,order,calendar,policy:defaultBatchPolicy,
        matched:true,now:later,revenueCents:12500,individualCostCents:11500},initialEconomy)
      assert.equal(review.status,'held')
      assert.deepEqual([review.matchKey,review.noticeKey,review.decisionKey],[null,null,null])
      assert.deepEqual([review.feeCents,review.refundCents,review.liveRelease],[0,0,false])
      assert.equal(JSON.stringify(order),saved)
      assert.equal(customerBatchStatus({tenant:order.tenant,customer:order.customer},order,row)?.quantity,100)
    }
  })
})
