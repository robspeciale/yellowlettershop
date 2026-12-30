import type { SupabaseClient } from '@supabase/supabase-js'
import { orderSender, sameSender, selectedSender, senderFromRecord } from './sender-selection'

export async function currentSender(db: SupabaseClient, owner: string, input: unknown) {
  const selected = selectedSender(input)
  if (!selected || selected.contactCardData.userId !== owner) return null
  const { data, error } = await db.from('contact_cards')
    .select('id,user_id,is_soft_deleted,first_name,last_name,company,email,phone,street_address,suite_unit_apt,city,state,zip_code')
    .eq('id', selected.contactCardId).eq('user_id', owner).eq('is_soft_deleted', false).maybeSingle()
  if (error || !data) return null
  const current = senderFromRecord(owner, data)
  return sameSender(current, selected) ? current : null
}

export function currentOrderSender(db: SupabaseClient, owner: string, state: Record<string, unknown>) {
  return currentSender(db, owner, orderSender(state))
}

export function returnAddress(input: unknown): string[] | null {
  const card = selectedSender(input)
  if (!card) return null
  const { firstName, lastName, company, address } = card.contactCardData
  return [firstName + ' ' + lastName, company, address.address_line_1, address.address_line_2,
    address.city + ', ' + address.state + ' ' + address.zip_code].filter(Boolean)
}
