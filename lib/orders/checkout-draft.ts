import { createHash } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { draftJSON } from './draft-json'

const id = z.string().uuid()
const time = z.string().datetime({ offset: true })
const draftSchema = z.object({
  user_id: id, id, status: z.literal('active'), updated_at: time,
  expires_at: time, order_state: z.record(z.unknown()),
})
export type Draft = z.infer<typeof draftSchema>

export const digest = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex')
// JSONB keys can arrive in a different order. Never store a second copy of customer data.
export function draftHash(draft: Draft) {
  return digest(draftJSON(draft.order_state))
}

export async function activeDraft(db: SupabaseClient, owner: string, draftId: unknown) {
  if (!id.safeParse(draftId).success) return null
  const { data, error } = await db.from('order_drafts')
    .select('id,user_id,status,updated_at,expires_at,order_state')
    .eq('id', draftId).eq('user_id', owner).eq('status', 'active').maybeSingle()
  const row = draftSchema.safeParse(data)
  if (error || !row.success || row.data.user_id !== owner || row.data.id !== draftId ||
      !(Date.parse(row.data.expires_at) > Date.now())) return null
  return row.data
}
