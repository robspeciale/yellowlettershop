import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { withAuth, AuthenticatedRequest } from '@/lib/auth/middleware'
import { createClient } from '@/utils/supabase/service'
import { createCheckoutQuote } from '@/lib/orders/checkout-quote'
import { CheckoutError } from '@/lib/orders/checkout-errors'

const PricingFromStateSchema = z.object({
  orderState: z.record(z.unknown()),
})

export const POST = withAuth(async (req: NextRequest, { userId }: AuthenticatedRequest) => {
  try {
    const body = await req.json()
    const { orderState } = PricingFromStateSchema.parse(body)

    const quote = await createCheckoutQuote(createClient(), userId, orderState)
    return NextResponse.json(quote.pricing)

  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
    }
    if (err instanceof CheckoutError) return NextResponse.json({ error: err.message }, { status: err.status })
    console.error('Checkout pricing failed')
    return NextResponse.json({ error: 'Pricing calculation failed' }, { status: 500 })
  }
})
