/**
 * Stripe Webhooks Handler
 *
 * Verifies and processes Stripe payment_intent events to reconcile order
 * payment state in the consolidated inline-payment model. The order's
 * authoritative payment status is set synchronously at authorize/approve;
 * this webhook is the backstop that re-syncs the `orders` row (by
 * stripe_payment_intent_id) if an API response was ever lost. It does NOT
 * advance fulfillment status (order_status) to avoid regressing an order that
 * has already shipped/completed — it only writes the money facts.
 */

import { NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import Stripe from 'stripe'
import { stripe } from '@/lib/payments/stripe-config'
import { createClient } from '@/utils/supabase/service'
import { processWebhookEvent } from '@/lib/payments/reconcile'
import {
  validateWebhookIp,
  checkWebhookRateLimit,
  logWebhookSecurity,
} from '@/lib/webhooks/security'

const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET!
const stripeWebhookIps = [
  '18.245.8.0/26',
  '3.130.192.231/32',
  '13.235.14.237/32',
  '13.235.122.149/32',
  '18.211.135.69/32',
  '3.89.151.48/32',
  '54.187.174.169/32',
  '54.187.205.235/32',
  '54.187.216.72/32',
]

if (!webhookSecret) {
  throw new Error('STRIPE_WEBHOOK_SECRET environment variable is required')
}

// Node.js runtime for crypto-based signature verification.
export const runtime = 'nodejs'

export async function POST(request: NextRequest) {
  const clientIp =
    request.headers.get('x-forwarded-for')?.split(',')[0] ||
    request.headers.get('x-real-ip') ||
    'unknown'

  try {
    if (process.env.NODE_ENV === 'production' && !validateWebhookIp(request, stripeWebhookIps)) {
      logWebhookSecurity(request, '/api/payments/webhooks/stripe', { valid: false, error: 'IP not in allowlist' })
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const rateLimitResult = checkWebhookRateLimit(clientIp, 60, 60000)
    if (!rateLimitResult.allowed) {
      logWebhookSecurity(request, '/api/payments/webhooks/stripe', { valid: false, error: 'Rate limit exceeded' })
      return NextResponse.json(
        { error: 'Rate limit exceeded' },
        {
          status: 429,
          headers: {
            'X-RateLimit-Remaining': rateLimitResult.remaining.toString(),
            'X-RateLimit-Reset': new Date(rateLimitResult.resetTime).toISOString(),
          },
        }
      )
    }

    if (!stripe) {
      return NextResponse.json({ error: 'Stripe not configured' }, { status: 500 })
    }

    const body = await request.text()
    const signature = (await headers()).get('stripe-signature')
    if (!signature) {
      logWebhookSecurity(request, '/api/payments/webhooks/stripe', { valid: false, error: 'Missing Stripe signature' })
      return NextResponse.json({ error: 'Missing Stripe signature' }, { status: 400 })
    }

    let event: Stripe.Event
    try {
      event = stripe.webhooks.constructEvent(body, signature, webhookSecret)
    } catch {
      logWebhookSecurity(request, '/api/payments/webhooks/stripe', { valid: false, error: 'Invalid signature' })
      return NextResponse.json({ error: 'Invalid signature' }, { status: 400 })
    }
    logWebhookSecurity(request, '/api/payments/webhooks/stripe', { valid: true })
    await processWebhookEvent(createClient(), stripe, event)
    return NextResponse.json({ received: true, processed: true })
  } catch {
    console.error('Stripe receipt or reconciliation incomplete')
    return NextResponse.json({ error: 'Webhook processing incomplete' }, { status: 500 })
  }
}

export async function GET() {
  return NextResponse.json({ error: 'Method not allowed' }, { status: 405 })
}
