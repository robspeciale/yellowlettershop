import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { withAuth } from '@/lib/auth/middleware'
import { createClient } from '@/utils/supabase/service'
import { createCheckoutQuote } from '@/lib/orders/checkout-quote'
import { assertDisplayedTotal, stateObject } from '@/lib/orders/checkout-input'
import { CheckoutError } from '@/lib/orders/checkout-errors'
import Stripe from 'stripe'

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
  apiVersion: '2025-08-27.basil'
})

const PaymentIntentSchema = z.object({
  orderState: z.record(z.unknown()),
  amount: z.number().finite().positive().optional(),
})

export const POST = withAuth(async (req: NextRequest, { userId }) => {
  try {
    const body = await req.json()
    const { orderState, amount } = PaymentIntentSchema.parse(body)
    
    const supabase = createClient()
    
    const quote = await createCheckoutQuote(supabase, userId, orderState)
    const { snapshot } = quote
    assertDisplayedTotal(amount ?? stateObject(orderState.pricing).totalPrice, snapshot.amountCents)
    if (snapshot.amountCents < 50) throw new CheckoutError(400, 'The order is below the minimum card payment.')
    
    // Get or create Stripe customer
    const { data: userProfile, error: profileError } = await supabase
      .from('user_profiles')
      .select('stripe_customer_id')
      .eq('user_id', userId)
      .single()

    if (profileError || !userProfile) throw new CheckoutError(503, 'The payment account could not be loaded.')

    let customerId = userProfile?.stripe_customer_id

    if (!customerId) {
      // Create new Stripe customer (email lives on auth.users, not user_profiles)
      const customer = await stripe.customers.create({
        metadata: {
          user_id: userId
        }
      })
      
      customerId = customer.id
      
      // Save customer ID to profile
      const { error: customerError } = await supabase
        .from('user_profiles')
        .update({ stripe_customer_id: customerId })
        .eq('user_id', userId)
      if (customerError) throw new CheckoutError(503, 'The payment account could not be saved.')
    }
    
    // Create payment intent with manual capture
    const paymentIntent = await stripe.paymentIntents.create({
      amount: snapshot.amountCents,
      currency: 'usd',
      customer: customerId,
      capture_method: 'manual', // This is key for authorization-only
      payment_method_types: ['card'],
      metadata: {
        user_id: userId,
        order_type: 'direct_mail',
        service_level: snapshot.mailingOptions.serviceLevel,
        record_count: String(snapshot.recordCount),
        checkout_version: '1',
        checkout_digest: snapshot.digest,
      },
      description: `Direct Mail Order - ${snapshot.mailingOptions.serviceLevel.replaceAll('_', ' ')} service`
    })
    
    // Inline-payment model: the PaymentIntent's authoritative state lives in
    // Stripe (carries metadata.user_id + amount). No separate payment_intents
    // table — the order row is created at /api/orders/submit, which verifies
    // this PI against Stripe and persists stripe_payment_intent_id + amounts on
    // the order itself.

    return NextResponse.json({
      paymentIntentId: paymentIntent.id,
      clientSecret: paymentIntent.client_secret,
      amount: snapshot.amountCents / 100,
      customerId
    })
    
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid request data' },
        { status: 400 }
      )
    }
    if (error instanceof CheckoutError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    
    if (error instanceof Stripe.errors.StripeError) {
      return NextResponse.json(
        { error: 'The payment provider could not prepare this payment. Try again.' },
        { status: 400 }
      )
    }
    
    console.error('Checkout payment intent creation failed')
    return NextResponse.json(
      { error: 'Payment intent creation failed' },
      { status: 500 }
    )
  }
})
