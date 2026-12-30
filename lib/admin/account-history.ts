import { dispatchReadLimit } from '@/lib/orders/mailing-review'
import { createServiceClient } from '@/utils/supabase/service'
import { accountResult, id, staffNotes } from './history-contract'
import { creditHistory } from './credit-history'
export { creditHistory } from './credit-history'
import { accountPayments, checkedPage, staffFields, staffSummary } from './order-history'

type Client = ReturnType<typeof createServiceClient>

export async function recentNotes(db:Client,userId:string) {
  const result = await db.from('user_notes').select('id,user_id,content,created_at',{count:'exact'})
    .eq('user_id',userId).order('created_at',{ascending:false,nullsFirst:false}).order('id',{ascending:false}).limit(50)
  if (result.error) return null
  const {rows} = checkedPage(result,50)
  if (rows.some(row=>row.user_id!==userId)) throw Error('Incorrect note account')
  return staffNotes.parse(rows.map(({id,content,created_at})=>({id,content,created_at})))
}

export async function getUserDetail(userId:string) {
  id.parse(userId)
  const db = createServiceClient()
  const {data:owner,error} = await db.from('user_profiles')
    .select('user_id,full_name,role,created_at,account_status').eq('user_id',userId).maybeSingle()
  if (error) throw Error('Profile unavailable')
  if (!owner) return null
  if (owner.user_id!==userId) throw Error('Incorrect profile')
  const [auth,orderResult,notes,credits] = await Promise.all([
    db.auth.admin.getUserById(userId),
    db.from('orders').select(staffFields,{count:'exact'})
      .eq('created_by',userId).order('created_at',{ascending:false,nullsFirst:false}).order('id',{ascending:false})
      .order('dispatched_at',{ascending:false,referencedTable:'order_dispatches'})
      .limit(dispatchReadLimit,{referencedTable:'order_dispatches'}).limit(20),
    recentNotes(db,userId),
    creditHistory(db,userId),
  ])
  const account = auth.error ? null : auth.data.user
  if (account && account.id!==userId) throw Error('Incorrect account')
  const {rows,total} = checkedPage(orderResult,20)
  if (rows.some(o=>o.created_by!==userId)) throw Error('Incorrect order account')
  return accountResult.parse({data:{
    profile:{user_id:userId,full_name:owner.full_name?.trim() || null,role:owner.role,
      created_at:owner.created_at,account_status:owner.account_status},
    email:account?.email ?? null,lastSignIn:account?.last_sign_in_at ?? null,accountVerified:!!account,
    orders:rows.map(staffSummary), orderCount:total, payments:rows.flatMap(accountPayments),
    notes,credits,
  }}).data
}
