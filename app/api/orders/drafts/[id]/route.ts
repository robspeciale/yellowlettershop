import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { privateOrderRequest } from '@/lib/orders/private-request'
import { draftOrder } from '@/lib/orders/draft-order'
import { createClient } from '@/utils/supabase/service'

const headers = { 'Cache-Control': 'private, no-store' }
const unavailable = () => NextResponse.json(
  { error: 'Check your orders before trying again.' }, { status: 409, headers }
)

export const GET = privateOrderRequest(async (req: NextRequest, { userId }) => {
  try {
    const url = new URL(req.url)
    const segments = url.pathname.split('/')
    const id = segments[segments.length - 1].toLowerCase()

    if (!z.string().uuid().safeParse(id).success) {
      return NextResponse.json({ error: 'Invalid draft ID' }, { status: 400, headers })
    }

    const supabase = createClient()

    const { data, error } = await supabase
      .from('order_drafts')
      .select('status, order_state, expires_at, updated_at')
      .eq('id', id)
      .eq('user_id', userId)
      .maybeSingle()

    if (error) throw error
    if (!data) {
      return NextResponse.json({ error: 'Draft not found' }, { status: 404, headers })
    }

    // The order insert can commit before either the attempt link or the draft close.
    // Only the server's payment records can identify the order. The draft JSON cannot.
    const { data: attempt, error: lookupError } = await supabase.from('checkout_attempts')
      .select('id, intent_id, order_id, quote_revision, amount_cents, capture_before, charge_id, decision, decided_at')
      .eq('owner_id', userId).eq('draft_id', id).maybeSingle()
    if (lookupError) throw lookupError
    const original = await draftOrder(supabase, userId, id)
    if (original.status === 'review' ||
        (original.status === 'found' && original.intent !== attempt?.intent_id)) return unavailable()
    if (attempt?.intent_id) {
      const { data: order, error: orderError } = await supabase.from('orders')
        .select('id, metadata, total_cost')
        .eq('created_by', userId).eq('stripe_payment_intent_id', attempt.intent_id).maybeSingle()
      if (orderError) throw orderError
      if (order) {
        const meta = order.metadata
        if (!z.string().uuid().safeParse(order.id).success ||
            (attempt.order_id !== null && attempt.order_id !== order.id) ||
            meta?.attempt_id !== attempt.id ||
            (original.status === 'found' ? original.id !== order.id || meta?.checkout_draft_id !== id
              : meta?.checkout_draft_id !== undefined) ||
            meta?.pricing_inputs?.quoteRevision !== attempt.quote_revision ||
            !attempt.charge_id || meta?.charge_id !== attempt.charge_id ||
            !attempt.capture_before || Date.parse(meta?.capture_before) !== Date.parse(attempt.capture_before) ||
            !Number.isSafeInteger(attempt.amount_cents) || attempt.amount_cents <= 0 ||
            typeof order.total_cost !== 'number' || Math.round(order.total_cost * 100) !== attempt.amount_cents) {
          return unavailable()
        }
        return NextResponse.json({ submittedOrderId: order.id }, { headers })
      }
    }
    // The reservation exists before a provider response. Even an empty
    // receipt may represent an interrupted checkout. The intent endpoint
    // can reconcile that exact attempt, but the editor may not replace it.
    if (data.status !== 'active' || attempt !== null) return unavailable()
    if (!(Date.parse(data.expires_at) > Date.now())) {
      return NextResponse.json({ error: 'Draft expired' }, { status: 404, headers })
    }

    return NextResponse.json(
      { orderState: data.order_state, updatedAt: data.updated_at },
      { headers }
    )

  } catch {
    return NextResponse.json({ error: 'Failed to load draft' }, { status: 500, headers })
  }
})
