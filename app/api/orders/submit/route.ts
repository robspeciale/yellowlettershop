import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { withAuth, AuthenticatedRequest } from '@/lib/auth/middleware'
import { createClient } from '@/utils/supabase/service'
import { generateProofForOrder, getUserEmail } from '@/lib/orders/generate-proof'
import { buildOrderInsert } from '@/lib/orders/order-insert'
import { createCheckoutQuote } from '@/lib/orders/checkout-quote'
import { assertCheckoutPayment } from '@/lib/orders/checkout-payment'
import { CheckoutError } from '@/lib/orders/checkout-errors'
import { stateObject } from '@/lib/orders/checkout-input'
import { trySendEmail } from '@/lib/email'
import { orderConfirmationEmail } from '@/lib/email/templates'
import Stripe from 'stripe'

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, { apiVersion: '2025-08-27.basil' })

const SubmitOrderSchema = z.object({
  orderState: z.record(z.unknown())
})

export const POST = withAuth(async (req: NextRequest, { userId }: AuthenticatedRequest) => {
  try {
    const body = await req.json()
    const { orderState } = SubmitOrderSchema.parse(body)

    const paymentId = z.string().min(1).max(255).safeParse(stateObject(orderState.payment).paymentIntentId)
    if (!paymentId.success) {
      return NextResponse.json(
        { error: 'Payment must be authorized before submitting' },
        { status: 400 }
      )
    }
    const paymentIntentId = paymentId.data
    const supabase = createClient()
    const quote = await createCheckoutQuote(supabase, userId, orderState)

    // SECURITY: verify the PaymentIntent server-side against Stripe (never trust
    // the client). Must be authorized (manual-capture → requires_capture), owned
    // by this user, and its amount must match the server-computed order total.
    let pi: Stripe.PaymentIntent
    try {
      pi = await stripe.paymentIntents.retrieve(paymentIntentId)
    } catch {
      return NextResponse.json({ error: 'Payment could not be verified. Please restart checkout.' }, { status: 402 })
    }
    assertCheckoutPayment(pi, quote.snapshot)

    const now = new Date().toISOString()

    // The partial unique index closes the concurrent-submit race for new orders.
    // Also reject legacy uses of this same authorization without rewriting them.
    const { data: existing, error: existingError } = await supabase.from('orders')
      .select('id').eq('stripe_payment_intent_id', paymentIntentId).limit(1).maybeSingle()
    if (existingError) throw new CheckoutError(503, 'The payment could not be checked for an existing order.')
    if (existing) throw new CheckoutError(409, 'This payment already belongs to a submitted order.')

    // Normalized (DB1-model) insert: queryable columns + payment inline on the
    // order; full wizard state retained in metadata for proof/design rendering.
    // amountAuthorized comes from Stripe (verified), not the client.
    const insert = buildOrderInsert(
      orderState,
      userId,
      { paymentIntentId, amountAuthorized: pi.amount / 100 },
      now,
      quote,
    )

    const { data: order, error: orderError } = await supabase
      .from('orders')
      .insert(insert)
      .select('id')
      .single()

    if (orderError?.code === '23505') {
      throw new CheckoutError(409, 'This payment already belongs to a submitted order.')
    }
    if (orderError || !order) throw new CheckoutError(503, 'The order could not be saved. Try again.')

    // Confirmation email + official proof — loud-on-failure but non-fatal.
    const email = await getUserEmail(userId)
    await trySendEmail(
      email,
      orderConfirmationEmail({
        orderId: order.id,
        shortId: order.id.split('-')[0].toUpperCase(),
        total: quote.snapshot.amountCents / 100,
        recordCount: quote.snapshot.recordCount,
        appUrl: process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000',
      })
    )

    const proof = await generateProofForOrder(order.id, userId)
    if (!proof.ok) {
      console.error(`Proof generation deferred for order ${order.id}: ${proof.error}`)
    }

    return NextResponse.json({
      orderId: order.id,
      status: 'submitted',
      proofUrl: proof.proofUrl ?? null,
    })
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
    }
    if (err instanceof CheckoutError) return NextResponse.json({ error: err.message }, { status: err.status })
    console.error('Checkout submission failed')
    return NextResponse.json({ error: 'Failed to submit order' }, { status: 500 })
  }
})
