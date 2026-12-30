import type { SupabaseClient } from '@supabase/supabase-js'

export type RefundSnapshot = {
  orderId:string
  intentId:string
  refundedCents:number
  reservation?: { id:string; actor_id:string; amount_cents:number }
}

type RefundRow = {
  id:string; order_id:string; intent_id:string; actor_id:string; amount_cents:number
  status:string; provider_id:string|null
}

// Compare every receipt to the balance actually reviewed. A second pending
// operation cannot be treated as available funds, even with a different ID.
export function refundsAgree(snapshot:RefundSnapshot, rows:RefundRow[]) {
  const ids=new Set<string>(), receipts=new Set<string>()
  let cents=0, reserved=false
  for (const row of rows) {
    if (!row.id || ids.has(row.id) || row.order_id!==snapshot.orderId || row.intent_id!==snapshot.intentId ||
        !Number.isSafeInteger(row.amount_cents) || row.amount_cents<=0) return false
    ids.add(row.id)
    const current=snapshot.reservation
    if (current?.id===row.id) {
      if (row.status!=='reserved' || row.provider_id!=null || current.actor_id!==row.actor_id ||
          current.amount_cents!==row.amount_cents) return false
      reserved=true
      continue
    }
    if (!['succeeded','canceled','failed'].includes(row.status) ||
        typeof row.provider_id!=='string' || !/^\S+$/.test(row.provider_id) || receipts.has(row.provider_id)) return false
    receipts.add(row.provider_id)
    if (row.status==='succeeded') cents+=row.amount_cents
  }
  return reserved===!!snapshot.reservation && Number.isSafeInteger(cents) && cents===snapshot.refundedCents
}

export async function verifiedRefundHistory(db:SupabaseClient,snapshot:RefundSnapshot) {
  const {data,error,count}=await db.from('refund_operations')
    .select('id,order_id,intent_id,actor_id,amount_cents,status,provider_id',{count:'exact'})
    .eq('order_id',snapshot.orderId)
  return !error && Array.isArray(data) && count===data.length && refundsAgree(snapshot,data)
}

export function recordedCents(amount:unknown) {
  if (typeof amount!=='number' || amount<0) return null
  const cents=Math.round(amount*100)
  return Number.isSafeInteger(cents) && cents/100===amount ? cents : null
}
