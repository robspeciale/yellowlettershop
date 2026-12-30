import { createHash } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import {
  consistentEntries, creditDisplayLimit, creditReadLimit, creditResult, creditRow, type CreditHistory,
} from './credit-contract'

const id=z.string().uuid()
const stored=z.object({
  id:z.unknown(),user_id:id,amount:z.unknown(),balance_after:z.unknown(),created_at:z.unknown(),
  description:z.unknown(),type:z.unknown(),
})

// No running balance is independently authoritative. Include the older entries
// in the comparison, even though the browser sees only the latest fifty.
export function reconcileCredits(userId:string,raw:unknown,total:unknown):CreditHistory|null {
  if(!id.safeParse(userId).success || !Array.isArray(raw) || raw.length!==total ||
      raw.length>creditReadLimit)return null
  const entries=[]
  for (const item of raw) {
    const record=stored.safeParse(item)
    if(!record.success || record.data.user_id!==userId)return null
    const {id,amount,balance_after,created_at,description,type}=record.data
    const entry=creditRow.safeParse({id,amount,balance_after,created_at,description,type})
    if(!entry.success || Date.parse(entry.data.created_at)>Date.now())return null
    entries.push(entry.data)
  }
  if(!consistentEntries(entries,true))return null
  const revision=createHash('sha256').update(JSON.stringify([userId,entries])).digest('hex')
  return creditResult.parse({userId,total,revision,hold:total===creditReadLimit?'limit':null,balance:entries[0]?.balance_after ?? 0,
    history:entries.slice(0,creditDisplayLimit)})
}

// Use the existing primary key to allow just one new entry after a given
// predecessor. Different staff, values and retries compete for the same UUID.
// This is an identifier, never proof of staff authority or of a valid balance.
export function successor(userId:string,previousId:string|undefined) {
  const key=createHash('sha256').update(JSON.stringify(
    ['yls.account-credit.1',userId,previousId ?? null])).digest()
  key[6]=(key[6]&15)|128
  key[8]=(key[8]&63)|128
  const hex=key.toString('hex')
  return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20,32)].join('-')
}

// New entries have application-specific UUIDv8 keys. A legacy entry is
// checked arithmetically, without claiming a historical audit confirmation.
type Entry={id:string;created_by:string;amount:number;balance_after:number;type:string}
async function receiptsAgree(db:SupabaseClient,userId:string,entries:Entry[]) {
  const marked=new Map<string,Entry>()
  for (let i=0;i<entries.length;i++){
    const row=entries[i]
    // New records are contiguous, newest first. A legacy writer cannot
    // bypass the audit checks by appending after a reviewed entry.
    if(row.id[14]!=='8')continue
    if(marked.size!==i)return false
    if(!id.safeParse(row.created_by).success || row.id!==successor(userId,entries[i+1]?.id))return false
    marked.set(row.id,row)
  }
  const result=await db.from('admin_audit_log')
    .select('id,actor_id,action,target_type,target_id,entry_id:new_value->>entryId,entry_type:new_value->>type,entry_amount:new_value->amount,entry_balance:new_value->balanceAfter',{count:'exact'})
    .eq('action','user_credit_added').eq('target_type','user').eq('target_id',userId)
    .not('new_value->>entryId','is',null).limit(creditReadLimit)
  if(result.error || !result.data || result.count!==result.data.length || result.count!==marked.size)return false
  const seen=new Set<string>()
  for(const event of result.data) {
    const found=marked.get(event.entry_id)
    if(!found || !id.safeParse(event.id).success || seen.has(event.id) || event.actor_id!==found.created_by ||
        event.action!=='user_credit_added' || event.target_type!=='user' || event.target_id!==userId ||
        event.entry_type!==found.type || event.entry_amount!==found.amount ||
        event.entry_balance!==found.balance_after)return false
    marked.delete(found.id)
    seen.add(event.id)
  }
  return !marked.size
}

export async function creditHistory(db:SupabaseClient,userId:string) {
  id.parse(userId)
  const response=await db.from('user_credits')
    .select('id,user_id,created_by,type,amount,balance_after,description,created_at',{count:'exact'})
    .eq('user_id',userId).order('created_at',{ascending:false,nullsFirst:false})
    .order('id',{ascending:false}).limit(creditReadLimit)
  if(response.error)return null
  if(response.data?.some(row=>row.user_id!==userId))throw Error('Incorrect credit account')
  const history=reconcileCredits(userId,response.data,response.count)
  if(!history || !response.data)return null
  try {
    if(await receiptsAgree(db,userId,response.data))return history
  } catch {
    // Interrupted reads have the same hold as a conflicting receipt.
  }
  return {...history,hold:'receipt' as const}
}
