import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

const reference = z.object({
  id: z.string().uuid(),
  stripe_payment_intent_id: z.string().regex(/^pi_[a-zA-Z0-9]+$/),
})

// The order can survive a lost or rolled-back attempt link. A missing attempt
// alone is never evidence that the customer needs another payment.
export async function draftOrder(db: SupabaseClient, owner: string, draft: string) {
  const { data, error } = await db.from('orders').select('id,stripe_payment_intent_id')
    .eq('created_by', owner).eq('metadata->>checkout_draft_id', draft).maybeSingle()
  if (error) return { status: 'review' } as const
  if (data === null) return { status: 'none' } as const
  const parsed = reference.safeParse(data)
  if (!parsed.success) return { status: 'review' } as const
  return { status: 'found', id: parsed.data.id, intent: parsed.data.stripe_payment_intent_id } as const
}
