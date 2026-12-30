import {randomUUID} from 'node:crypto'
import {alice,bob} from './history-example'

export const clock = '2027-01-02T11:15:00.500Z'
export const counted = {
  checkedAt:clock,metrics:{
    orders:{total:1001,thisMonth:5,lastMonth:9},
    users:{total:2034,thisMonth:25,lastMonth:11},
  },
}
export const service = {
  checkedAt:clock,services:[
    {name:'Supabase',status:'checked'}, {name:'Stripe',status:'unchecked'}, {name:'AccuZIP',status:'unchecked'},
  ],
}
export function report(days:number) {
  return {...structuredClone(counted),payments:{
    state:'recorded',revenue:{total:197,thisMonth:197,lastMonth:0},
    averageOrderValue:197,capturedOrders:1,
    topCustomers:[{userId:alice,fullName:'Fictional Violet',orderCount:1,totalSpent:197}],
    timeline:Array.from({length:days},(_,i)=>({
      date:new Date(Date.parse(clock)-(days-1-i)*86400000).toISOString().slice(0,10),
      orders:i===days-1 ? 1 : 0,revenue:i===days-1 ? 197 : 0,
    })),
  }}
}

// The mode bit is order data in an in-memory fixture. No provider SDK or credentials.
function example(owner:string,captured:number,refunded:number,at:string,test=false) {
  const id=randomUUID(), intent='pi_'+id.replaceAll('-',''), attemptId=randomUUID(), charge='ch_'+intent.slice(3)
  const quote='e'.repeat(64)
  const order={
    id,created_by:owner,amount_captured:captured,amount_refunded:refunded,
    total_cost:captured,amount_authorized:captured,paid_live:!test,
    captured_at:at,refunded_at:refunded ? '2027-01-02T07:15:58Z' : null,
    payment_amount:captured,payment_currency:'usd',payment_status:refunded===captured ? 'refunded' : 'captured',
    stripe_payment_intent_id:intent,charge_ref:charge,attempt_ref:attemptId,
    quote_ref:quote,payment_quote:quote,payment_intent:intent,
  }
  const attempt={
    id:attemptId,order_id:id,owner_id:owner,quote_revision:quote,charge_id:charge,intent_id:intent,
    amount_cents:Math.round(captured*100),decision:'capture',
  }
  const refunds=refunded>0 ? [{
    id:randomUUID(),actor_id:randomUUID(),provider_id:'re_'+randomUUID(),amount_cents:Math.round(refunded*100),
    order_id:id,intent_id:intent,status:'succeeded',
  }] : []
  return {order,attempt,refunds}
}

export function ledger() {
  return [
    example(alice,217.50,20.50,'2026-12-31T23:59:59.999999Z'),
    example(alice,12.34,0,'2026-12-31T20:00:00-04:00'),
    example(bob,100,100,'2027-01-02T00:00:00Z'),
    example(bob,999.99,0,'2027-01-02T00:00:00Z',true),
  ]
}
