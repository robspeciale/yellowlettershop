import type { SupabaseClient } from '@supabase/supabase-js'

// Never follow a replacement profile link in the middle of an operation.
// A completed provider response still belongs to the original attempt.
export async function paymentCustomerMatches(db: SupabaseClient, owner: string, expected: unknown) {
  if (typeof expected !== 'string' || !expected.trim()) return false
  const { data, error } = await db.from('user_profiles').select('stripe_customer_id')
    .eq('user_id', owner).single()
  return !error && data?.stripe_customer_id === expected
}
