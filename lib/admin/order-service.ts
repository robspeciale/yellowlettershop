import { dispatchReadLimit } from '@/lib/orders/mailing-review'
import { refundableBalance } from './refund-review'
import { verifiedRefundHistory } from '@/lib/payments/refund-history'
import { createServiceClient } from '@/utils/supabase/service'
import { auditAction, detailResult, id, listing } from './history-contract'
import { checkedPage, inlinePayments, staffFields, staffSummary } from './order-history'
import type { AdminOrderFilters } from './types'
export { inlinePayments } from './order-history'

type Client = ReturnType<typeof createServiceClient>

// A missing profile must neither hide the order nor attach a different user.
async function profiles(db:Client, keys:(string | null)[]) {
  const result = new Map<string,{user_id:string;full_name:string|null}>()
  const owners = new Set(keys.filter((key):key is string=>!!key))
  if (owners.size===0) return result
  const {data,error} = await db.from('user_profiles').select('user_id,full_name').in('user_id',[...owners])
  if (error || !Array.isArray(data)) return result
  for (const {user_id,full_name} of data) {
    if (!owners.has(user_id) || result.has(user_id)) throw Error('Inconsistent profile')
    result.set(user_id,{user_id,full_name:full_name?.trim() || null})
  }
  return result
}

export async function listOrders(filters:AdminOrderFilters) {
  const db = createServiceClient()
  const { page=1, limit=25, sortBy='created_at' } = filters
  const offset = (page-1)*limit
  let query = db.from('orders').select(staffFields,{count:'exact'})
  if (filters.status) query = query.eq('status',filters.status)
  if (filters.userId) query = query.eq('created_by',filters.userId)
  if (filters.dateFrom) query = query.gte('created_at',filters.dateFrom)
  if (filters.dateTo) query = query.lte('created_at',filters.dateTo)
  const ascending = filters.sortOrder==='asc'
  const { rows,total } = checkedPage(await query
    .order(sortBy,{ascending,nullsFirst:false}).order('id',{ascending})
    .order('dispatched_at',{ascending:false,referencedTable:'order_dispatches'})
    .limit(dispatchReadLimit,{referencedTable:'order_dispatches'}).range(offset,offset+limit-1),limit,offset)

  if (rows.some(o=>(filters.userId && o.created_by!==filters.userId) ||
      (filters.status && o.status!==filters.status))) throw Error('Incorrect order filter')
  const orders = rows.map(staffSummary)
  const people = await profiles(db,orders.map(o=>o.created_by))
  return listing.parse({
    orders:orders.map(o=>({...o,user_profiles:o.created_by ? people.get(o.created_by) ?? null : null})),
    total,page,limit,
  })
}

async function history(db:Client,orderId:string) {
  const response = await db.from('admin_audit_log')
    .select('id,action,created_at,target_id,target_type',{count:'exact'})
    .eq('target_id',orderId).eq('target_type','order')
    .order('created_at',{ascending:false,nullsFirst:false}).order('id',{ascending:false}).limit(20)
  if (response.error) return null
  const {rows} = checkedPage(response,20)
  if (rows.some(r=>r.target_id!==orderId || r.target_type!=='order')) throw Error('Incorrect history')
  return rows.map(r=>({id:r.id,created_at:r.created_at,action:auditAction.catch('other').parse(r.action)}))
}

export async function getOrderDetail(orderId:string) {
  id.parse(orderId)
  const db = createServiceClient()
  const { data,error } = await db.from('orders').select(staffFields).eq('id',orderId)
    .order('dispatched_at',{ascending:false,referencedTable:'order_dispatches'})
    .limit(dispatchReadLimit,{referencedTable:'order_dispatches'}).maybeSingle()
  if (error) throw Error('Order unavailable')
  if (!data) return null
  if (data.id !== orderId) throw Error('Incorrect order')
  const order = staffSummary(data)
  const [people,timeline] = await Promise.all([profiles(db,[order.created_by]),history(db,orderId)])
  const user = order.created_by ? people.get(order.created_by) ?? null : null
  const payments=inlinePayments(data)
  const first=payments[0]
  const balance=first && refundableBalance(first)
  let refundReview=first?.status==='captured'
  if (order.created_by && first?.stripe_payment_intent_id && balance) {
    const intentId=first.stripe_payment_intent_id
    const refundedCents=balance.refundedCents
    refundReview=!await verifiedRefundHistory(db,{orderId,intentId,refundedCents})
  }
  return detailResult.parse({data:{order,user,timeline,payments,refundReview}}).data
}
