import { z } from 'zod'
import type { OrderState } from '@/types/orders'

const orderId = z.string().uuid()
const submitted = z.object({ submittedOrderId: orderId }).strict()
const saved = z.object({
  // The editor can read an older artwork-only draft. The wizard separately
  // requires a supported step before displaying customer data.
  orderState: z.object({ orderId: orderId.optional() }).passthrough(),
  updatedAt: z.string().max(40).datetime({ offset: true }).refine(x => Number.isFinite(Date.parse(x))),
}).strict()
const unconfirmed = 'We could not confirm submission. Check your orders before trying again.'

export async function readDraft(id: string, request: (url: string, options?: RequestInit) => Promise<Response> = fetch) {
  if (!orderId.safeParse(id).success) throw Error('Invalid draft reference')
  const response = await request('/api/orders/drafts/' + encodeURIComponent(id), { cache: 'no-store' })
  if (response.status !== 200) throw new Error('Unable to load draft')
  const data: unknown = await response.json()
  const order = submitted.safeParse(data)
  if (order.success) return order.data
  const parsed = saved.safeParse(data)
  if (!parsed.success || (parsed.data.orderState.orderId !== undefined && parsed.data.orderState.orderId !== id)) {
    throw new Error('Incomplete or conflicting draft')
  }
  return { orderState: parsed.data.orderState as unknown as OrderState, updatedAt: parsed.data.updatedAt }
}

// A missing reply can mean the insert succeeded. Never repeat the POST to find out.
export async function submitWithRecovery(state: Partial<OrderState>,
  request: (url: string, options?: RequestInit) => Promise<Response> = fetch): Promise<string> {
  const draftId = orderId.parse(state.orderId)
  try {
    const response = await request('/api/orders/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderState: state }),
    })
    if (response.ok) return orderId.parse((await response.json()).orderId)
  } catch {
    // The connection or response body was lost. Use the same lookup as a page refresh.
  }
  const current = await readDraft(draftId, request).catch(() => null)
  if (current && 'submittedOrderId' in current) return current.submittedOrderId
  throw new Error(unconfirmed)
}
