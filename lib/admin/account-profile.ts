import type { SupabaseClient } from '@supabase/supabase-js'
import { id } from './history-contract'

export async function hasAccount(db:SupabaseClient,userId:string) {
  id.parse(userId)
  const {data,error}=await db.from('user_profiles').select('user_id').eq('user_id',userId).maybeSingle()
  if(error || (data && data.user_id!==userId))throw Error('Profile unavailable')
  return data!=null
}

export async function verifiedAccount(db:SupabaseClient,userId:string) {
  if(!await hasAccount(db,userId))return false
  const lookup=await db.auth.admin.getUserById(userId)
  return !lookup.error && lookup.data?.user?.id===userId
}
