import type { SupabaseClient } from '@supabase/supabase-js'
import { draftOrder } from './draft-order'

// Even an attempt waiting for an intent has reserved the original terms.
// A surviving order is independent evidence after a lost attempt link.
export async function draftIdle(db: SupabaseClient, owner: string, draft: string) {
  const { data, error } = await db.from('checkout_attempts').select('id')
    .eq('owner_id', owner).eq('draft_id', draft).maybeSingle()
  if (error || data !== null) return false
  return (await draftOrder(db, owner, draft)).status === 'none'
}
