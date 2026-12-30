import { randomUUID } from 'node:crypto'
import { productionExample } from '../../fulfillment/production-example'

export function stub(name:string,exports:unknown) {
  const file = require.resolve(name)
  require.cache[file] = {id:file,filename:file,loaded:true,exports} as NodeModule
}

export const staff=randomUUID(), other=randomUUID(), alice=randomUUID(), bob=randomUUID()
export const orderId='abc00031-0000-4000-8000-000000000017'
export const stamp='2026-12-04T12:00:00.123987Z'
export const sample = productionExample(orderId,alice)
const mailed = sample.record.shipment.at, delivered=sample.record.delivery.at
export const original = {
  ...sample.order,status:'completed',shipped_at:mailed,delivered_at:delivered,created_at:stamp,submitted_at:stamp,
  order_dispatches:[{...sample.projected,status:'delivered',notice:'sent',shipped_at:mailed,delivered_at:delivered,
    correction:null, review_hold:null}],
  stripe_payment_intent_id:'pi_FictionalTest',service:'full_service',format:'postcard_4x6',
  metadata:{private:'internal-fiction',order_state:{pricing:{total:92864,recordCount:505}}},
}
export const person = {user_id:alice,full_name:'Fictional owner'}
export const row = {
  id:orderId,created_by:alice,displayStatus:'review',total_cost:217.50,record_count:37,created_at:stamp,
  submitted_at:null,serviceLevel:'full_service',format:'postcard_4x6',
}
export const charge = {
  amount:217.50,amount_captured:217.50,amount_refunded:20.50,captured_at:stamp,refunded_at:delivered,
  status:'captured',
}
export const purchase = {order:row,user:person,refundReview:false,
  payments:[{...charge,stripe_payment_intent_id:'pi_FictionalTest'}],
  timeline:[{id:randomUUID(),action:'order_dispatch_status_changed',created_at:stamp}]}
export const account = {
  profile:{...person,role:'user',created_at:stamp,account_status:'active'},email:'fictional@example.invalid',
  accountVerified:true,lastSignIn:stamp,
  orders:[row,...Array.from({length:19},()=>({...row,displayStatus:'submitted',id:randomUUID()}))],
  orderCount:25,payments:[{...charge,orderId,linked:true}],notes:[],credits:{userId:alice,hold:null,total:0,revision:'a'.repeat(64),balance:0,history:[]},
}
