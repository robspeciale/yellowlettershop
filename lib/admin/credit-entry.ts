import type { SupabaseClient } from '@supabase/supabase-js'
import { verifiedAccount } from './account-profile'
import { cents, creditMoney, creditReadLimit, creditReceipt, entryRequest, type RequestedEntry } from './credit-contract'
import { creditHistory, successor } from './credit-history'
import { id } from './history-contract'

export async function addUserCredit(
  db:SupabaseClient,userId:string,request:RequestedEntry,actorId:string,
) {
  id.parse(actorId)
  const input=entryRequest.parse(request)
  if(!await verifiedAccount(db,userId))return null
  const reviewed=await creditHistory(db,userId)
  if(!reviewed || reviewed.hold || reviewed.revision!==input.revision || reviewed.total>=creditReadLimit)return null
  const amount=input.amount
  const balance=(cents(reviewed.balance)+cents(amount))/100
  if(!creditMoney.safeParse(balance).success)return null
  const entryId=successor(userId,reviewed.history[0]?.id)
  // No upsert. A conflict or interrupted insert must be checked on the account.
  const saved=await db.from('user_credits').insert({
    id:entryId,user_id:userId,amount,type:input.type,description:input.description,
    reference_id:input.referenceId ?? null,reference_type:input.referenceType ?? null,
    balance_after:balance,created_by:actorId,
  }).select('id,user_id,created_by').single()
  if(saved.error || saved.data?.id!==entryId || saved.data.user_id!==userId ||
      saved.data.created_by!==actorId)return null

  // Only a checked receipt permits a success response. Never repeat an entry
  // to fix a missing audit event. Keep the staff explanation in the ledger.
  const event=await db.from('admin_audit_log').insert({
    actor_id:actorId,action:'user_credit_added',target_type:'user',target_id:userId,
    new_value:{entryId,amount,type:input.type,balanceAfter:balance},
  }).select('id,actor_id,action,target_type,target_id').single()
  if(event.error || !id.safeParse(event.data?.id).success || event.data?.actor_id!==actorId ||
      event.data.action!=='user_credit_added' || event.data.target_type!=='user' ||
      event.data.target_id!==userId)return null
  const latest=await creditHistory(db,userId)
  const current=latest?.history[0]
  if(!latest || latest.hold==='receipt' || latest.total!==reviewed.total+1 || latest.balance!==balance || current?.id!==entryId ||
      current.amount!==amount || current.type!==input.type || current.description!==input.description)return null
  return creditReceipt.parse({id:entryId,user_id:userId,amount,balance_after:balance,revision:latest.revision})
}
