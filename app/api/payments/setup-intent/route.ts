import { NextRequest, NextResponse } from 'next/server'
import Stripe from 'stripe'
import { privateOrderRequest } from '@/lib/orders/private-request'
import { requireStripe } from '@/lib/payments/stripe-config'
import { CustomerService } from '@/lib/payments/customer-service'
import { providerMode } from '@/lib/payments/order-payment'

/**
 * SetupIntent — saves a card WITHOUT charging it.
 *
 * The order flow authorizes against a saved payment method, so a first-time
 * customer needs a way to attach one before checkout can proceed. Card data
 * goes straight from the browser to Stripe via the Payment Element; nothing
 * sensitive touches this server.
 *
 * Saving a card does not authorize a new hold or a recurring order.
 */
export const POST = privateOrderRequest(async (req: NextRequest, { userId }) => {
  try {
    const stripe = requireStripe()
    const service = new CustomerService()
    const customerId = await service.ensureCustomer(userId, undefined, req.signal)
    if (!await service.matchesProfile(userId, customerId)) {
      return NextResponse.json({ error: 'Check your card setup.' }, { status: 409 })
    }

    req.signal.throwIfAborted()
    const setupIntent = await stripe.setupIntents.create({
      customer: customerId,
      usage: 'off_session',
      // Card only: the checkout path authorizes with manual capture, which
      // redirect-based methods do not support.
      payment_method_types: ['card'],
      metadata: { user_id: userId },
    })

    if (!setupIntent.client_secret || setupIntent.customer !== customerId ||
        setupIntent.metadata?.user_id !== userId || !providerMode(setupIntent.livemode) ||
        !await service.matchesProfile(userId, customerId)) {
      return NextResponse.json({ error: 'Check your card setup.' }, { status: 409 })
    }

    return NextResponse.json({ clientSecret: setupIntent.client_secret },
      { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {

    if (error instanceof Stripe.errors.StripeError) {
      return NextResponse.json({ error: 'Card setup failed.' }, { status: 400 })
    }

    return NextResponse.json(
      { error: 'Could not start card setup' },
      { status: 500 }
    )
  }
})
