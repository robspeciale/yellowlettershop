import { NextRequest, NextResponse } from 'next/server'
import type Stripe from 'stripe'
import { z } from 'zod'
import { privateOrderRequest } from '@/lib/orders/private-request'
import { CustomerService } from '@/lib/payments/customer-service'
import { providerMode } from '@/lib/payments/order-payment'
import { requireStripe } from '@/lib/payments/stripe-config'

const headers = { 'Cache-Control': 'private, no-store' }
const methodId = z.string().regex(/^pm_[a-zA-Z0-9]+$/).max(120)
const unavailable = () => NextResponse.json({ error: 'Check your saved cards before retrying.' }, { status: 409, headers })
const missing = () => NextResponse.json({ error: 'Payment method not found.' }, { status: 404, headers })

function ownedCard(method: Stripe.PaymentMethod, customer: string) {
  return method.type === 'card' && !!method.card && method.customer === customer && providerMode(method.livemode)
}

export const GET = privateOrderRequest(async (req: NextRequest, { userId }) => {
  try {
    const service = new CustomerService()
    const customer = await service.linkedCustomer(userId)
    if (!customer) return NextResponse.json([], { headers })
    req.signal.throwIfAborted()
    const methods = await requireStripe().paymentMethods.list({ customer, type: 'card' })
    if (methods.data.some(method => !ownedCard(method, customer) || !methodId.safeParse(method.id).success) ||
        new Set(methods.data.map(method => method.id)).size !== methods.data.length ||
        !await service.matchesProfile(userId, customer)) return unavailable()
    return NextResponse.json(methods.data.map(method => ({
      id: method.id, brand: method.card!.brand, last4: method.card!.last4,
      expMonth: method.card!.exp_month, expYear: method.card!.exp_year, isDefault: false,
    })), { headers })
  } catch {
    return unavailable()
  }
})

// Only the in-app SetupIntent flow verifies the customer's card setup.
export const POST = privateOrderRequest(async () => NextResponse.json(
  { error: 'Use the card setup form to save a card.' }, { status: 405, headers: { ...headers, Allow: 'GET, DELETE' } }
))

export const DELETE = privateOrderRequest(async (req: NextRequest, { userId }) => {
  const ids = req.nextUrl.searchParams.getAll('id')
  const parsed = z.tuple([methodId]).safeParse(ids)
  if (!parsed.success) return NextResponse.json({ error: 'Choose one saved card.' }, { status: 400, headers })
  const [id] = parsed.data
  try {
    const service = new CustomerService()
    const customer = await service.linkedCustomer(userId)
    if (!customer) return missing()
    const api = requireStripe()
    const method = await api.paymentMethods.retrieve(id)
    if (method.id !== id || !ownedCard(method, customer)) return missing()
    if (!await service.matchesProfile(userId, customer)) return unavailable()
    req.signal.throwIfAborted()
    const detached = await api.paymentMethods.detach(id)
    if (detached.id !== id || detached.customer !== null || !providerMode(detached.livemode)) return unavailable()
    return NextResponse.json({ success: true }, { headers })
  } catch {
    return unavailable()
  }
})
