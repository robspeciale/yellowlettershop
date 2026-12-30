import 'server-only'
import { fulfillmentRecipients } from './dispatch-snapshot'

export interface RecipientSourceOrder {
  metadata?: { order_state?: Record<string, unknown> } | null
  created_by?: string | null
}

// A mutable legacy list cannot establish who approved which address.
export function loadRecipients(order: RecipientSourceOrder): Record<string, unknown>[] {
  const snapshot = fulfillmentRecipients(order.metadata?.order_state)
  if (!snapshot || !order.created_by) throw new Error('Legacy order needs recipient and payment review before printing')
  return snapshot
}
