import { NextRequest, NextResponse } from 'next/server'
import { privateOrderRequest } from '@/lib/orders/private-request'
import { createClient } from '@/utils/supabase/service'
import { activeDraft, approvalRequest, confirmSample, reviewAgain } from '@/lib/orders/checkout-review'
import { loadPricingConfig } from '@/lib/orders/pricing-config'
import { loadTrustedCheckout } from '@/lib/orders/trusted-checkout'

const headers = { 'Cache-Control': 'private, no-store' }
const conflict = () => NextResponse.json({ error: reviewAgain }, { status: 409, headers })

// Records a checkout sample only. It cannot approve an official proof or create a payment.
export const POST = privateOrderRequest(async (req: NextRequest, { userId }) => {
  const input = approvalRequest.safeParse(await req.json().catch(() => null))
  if (!input.success) return NextResponse.json({ error: 'Invalid review.' }, { status: 400, headers })
  try {
    const db = createClient()
    const draft = await activeDraft(db, userId, input.data.orderId)
    if (!draft) return conflict()
    const quote = await loadTrustedCheckout(db, userId, draft.order_state, await loadPricingConfig(db), false)
    if (!quote.ok) return conflict()
    const receipt = await confirmSample(db, draft, quote, input.data, req.signal)
    if (!receipt) return conflict()
    return NextResponse.json(receipt, { headers })
  } catch {
    return NextResponse.json({ error: 'Review unavailable. Keep your draft.' }, { status: 503, headers })
  }
})
