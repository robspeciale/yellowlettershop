import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { recordedCents, refundsAgree } from '@/lib/payments/refund-history'
import { id, when } from './history-contract'
import type { RevenueOrderRow } from './analytics-core'

const fields = [
  'id','created_by','payment_status','total_cost','amount_authorized','amount_captured','amount_refunded',
  'payment_amount:metadata->order_state->payment->amount','payment_currency:metadata->order_state->payment->>currency',
  'captured_at','refunded_at','stripe_payment_intent_id','paid_live:metadata->order_state->payment->livemode',
  'attempt_ref:metadata->>attempt_id','charge_ref:metadata->>charge_id','quote_ref:metadata->pricing_inputs->>quoteRevision',
  'payment_quote:metadata->order_state->payment->>quoteRevision',
  'payment_intent:metadata->order_state->payment->>paymentIntentId',
].join(',')
const ref=z.string().regex(/^\S+$/)
const cents=z.number().int().safe().positive()
const order=z.object({
  id,created_by:id, payment_status:z.enum(['captured','refunded']),
  amount_captured:z.number(),amount_refunded:z.number().nullable(),total_cost:z.number(),amount_authorized:z.number(),
  payment_amount:z.number(),payment_currency:z.literal('usd'),
  captured_at:when,refunded_at:when.nullable(),stripe_payment_intent_id:z.string().regex(/^pi_[A-Za-z0-9]+$/),
  paid_live:z.literal(true),attempt_ref:id,charge_ref:ref,quote_ref:z.string().regex(/^[0-9a-f]{64}$/),
  payment_quote:ref,payment_intent:ref,
})
const attempt=z.object({
  id,order_id:id,owner_id:id,intent_id:ref,charge_id:ref,decision:z.literal('capture'),
  amount_cents:cents,quote_revision:ref,
})
const refund=z.object({
  id,order_id:id,intent_id:ref,amount_cents:cents,status:ref,provider_id:ref,actor_id:id,
})
type Order=z.infer<typeof order>

function complete(result:{data:unknown;count:number|null;error:unknown}) {
  const {data,count,error}=result
  // Never aggregate a capped PostgREST result, even when it contains many rows.
  if (error || !Array.isArray(data) || count!==data.length || data.some(row=>!id.safeParse(row?.id).success) ||
      new Set(data.map(row=>row.id)).size!==data.length) throw Error('Incomplete payment history')
  return data
}

async function confirmBatch(db:SupabaseClient,orders:Order[],seenReceipts:Set<string>) {
  const ids=orders.map(row=>row.id)
  const [attempts,refunds]=await Promise.all([
    db.from('checkout_attempts')
      .select('id,order_id,owner_id,intent_id,charge_id,decision,amount_cents,quote_revision',{count:'exact'})
      .in('order_id',ids),
    db.from('refund_operations')
      .select('id,order_id,intent_id,actor_id,amount_cents,status,provider_id',{count:'exact'})
      .in('order_id',ids),
  ])
  const decisions=attempt.array().parse(complete(attempts))
  const entries=refund.array().parse(complete(refunds))
  if (decisions.length!==orders.length) throw Error('Missing payment evidence')
  for (const entry of entries) {
    if (!ids.includes(entry.order_id) || seenReceipts.has(entry.provider_id)) throw Error('Unmatched receipt')
    seenReceipts.add(entry.provider_id)
  }
  for (const row of orders) {
    const decision=decisions.find(item=>item.order_id===row.id)
    const amount=recordedCents(row.amount_captured)
    const refunded=recordedCents(row.amount_refunded??0)
    if (!decision || decision.owner_id!==row.created_by || decision.id!==row.attempt_ref ||
        decision.intent_id!==row.stripe_payment_intent_id || decision.charge_id!==row.charge_ref ||
        row.payment_intent!==decision.intent_id || decision.quote_revision!==row.quote_ref ||
        row.payment_quote!==row.quote_ref || decision.amount_cents!==amount ||
        amount!==recordedCents(row.payment_amount) || amount!==recordedCents(row.amount_authorized) || amount!==recordedCents(row.total_cost) ||
        refunded===null || refunded>amount || (refunded===amount)!==(row.payment_status==='refunded') ||
        !refundsAgree({orderId:row.id,intentId:decision.intent_id,refundedCents:refunded},
          entries.filter(entry=>entry.order_id===row.id))) throw Error('Payment requires review')
  }
}

// This is a local consistency check on recorded orders. It cannot verify a
// provider account, settlement, a later event or a supplier obligation.
export async function recordedCaptures(db:SupabaseClient,now:number):Promise<RevenueOrderRow[]> {
  // Include incomplete payments whose status or date contradicts an empty amount.
  const result=await db.from('orders').select(fields,{count:'exact'}).or([
    'payment_status.in.(captured,refunded,partially_refunded,disputed)','amount_captured.neq.0',
    'amount_refunded.neq.0','captured_at.not.is.null','refunded_at.not.is.null',
  ].join(','))
  const source=complete(result)
  // A reserved capture can survive a lost reply, leaving no amount on the
  // order. Read decision references only. An unused authorization has none.
  const decided=complete(await db.from('checkout_attempts').select('id,order_id',{count:'exact'}).eq('decision','capture'))
  const candidates=new Map(source.map(row=>[row.id,row.attempt_ref]))
  if (decided.some(r=>candidates.get(r.order_id)!==r.id)) throw Error('Unresolved capture')
  const records=order.array().parse(source.filter(row=>row.paid_live!==false))
  const decisions=new Set(decided.map(row=>row.id))
  if (records.some(r=>!decisions.has(r.attempt_ref))) throw Error('Missing capture')
  for (const key of ['stripe_payment_intent_id','charge_ref','attempt_ref'] as const) {
    if (new Set(records.map(r=>r[key])).size!==records.length) throw Error('Duplicate payment')
  }
  for (const row of records) {
    const at=Date.parse(row.captured_at)
    if (at>now || ((row.amount_refunded??0)>0)!==(row.refunded_at!==null) ||
        (row.refunded_at && (Date.parse(row.refunded_at)<at || Date.parse(row.refunded_at)>now))) {
      throw Error('Invalid payment date')
    }
  }
  const receipts=new Set<string>()
  // Keep each list of order references comfortably within a normal request URL.
  for (let i=0;i<records.length;i+=40) await confirmBatch(db,records.slice(i,i+40),receipts)
  return records.map(({created_by,amount_captured,amount_refunded,captured_at})=>
    ({created_by,amount_captured,amount_refunded,captured_at}))
}
