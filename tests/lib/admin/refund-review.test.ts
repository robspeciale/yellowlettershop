import { strict as assert } from 'node:assert'
import { describe,it } from 'mocha'
import { refundsAgree,recordedCents } from '@/lib/payments/refund-history'
import { refundableBalance } from '@/lib/admin/refund-review'
import { inlinePayments } from '@/lib/admin/order-history'
import { charge,orderId,purchase,staff } from './history-example'

const refund={id:'original',amount_cents:2050,intent_id:'pi_FictionalTest',order_id:orderId,actor_id:staff,
  status:'succeeded',provider_id:'re_fictional'}
const snapshot={orderId,intentId:refund.intent_id,refundedCents:2050}
describe('Verified refund balance',()=>{
  it('preserves dollars and uses integer cents at the payment boundary',()=>{
    const entry=purchase.payments[0]
    assert.deepEqual(refundableBalance(entry),{refundedCents:2050,remainingCents:19700})
    assert.equal(recordedCents(123.45),12345)
    for (const invalid of [NaN,Infinity,'2',0.005,null,-12,1e21]) assert.equal(recordedCents(invalid),null)
    for (const delta of [{amount_captured:null},{amount_captured:200},{status:'refunded'},
      {stripe_payment_intent_id:'pi_not_valid'},{amount_refunded:217.50},{amount_refunded:-3}]) {
      assert.equal(refundableBalance({...entry,...delta}),null)
    }
  })
  it('keeps unlinked evidence visible and ineligible for a refund',()=>{
    const rows=inlinePayments({...charge,payment_status:'captured',total_cost:217.5})
    assert.equal(rows.length,1)
    assert.equal(rows[0].stripe_payment_intent_id,null)
    assert.equal(rows[0].amount_captured,217.5)
    assert.equal(refundableBalance(rows[0]),null)
  })
  it('requires all confirmed refunds once, bound to the exact order and intent',()=>{
    assert.equal(refundsAgree(snapshot,[refund]),true)
    assert.equal(refundsAgree(snapshot,[]),false)
    for(const change of [{provider_id:null},{provider_id:' '},{intent_id:'other'},{order_id:'other'},
      {amount_cents:2051},{status:'pending'},{status:'reserved'},{status:'unknown'}]) {
      assert.equal(refundsAgree(snapshot,[{...refund,...change}]),false)
    }
    for(const extra of [refund,{...refund,provider_id:'next'},{...refund,id:'other'}]) {
      assert.equal(refundsAgree({...snapshot,refundedCents:4100},[refund,extra]),false)
    }
  })
  it('only admits the exact reservation and no other outstanding claim',()=>{
    const reservation={id:'current',actor_id:staff,amount_cents:1000}
    const expected={...snapshot,reservation}
    const row={...refund,...reservation,provider_id:null,status:'reserved'}
    assert.ok(refundsAgree(expected,[row,refund]))
    assert.ok(!refundsAgree(expected,[refund]))
    for(const extra of [{...row,id:'other'},{...row,amount_cents:1001},{...row,actor_id:'other'},
      {...row,status:'pending'},{...row,provider_id:'receipt'}]) {
      assert.ok(!refundsAgree(expected,[refund,extra]))
    }
    assert.ok(!refundsAgree(expected,[refund,row,{...row,id:'other'}]))
  })
})
