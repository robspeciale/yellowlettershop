import { strict as assert } from 'node:assert'
import { z } from 'zod'
import * as errors from '../../lib/orders/checkout-errors'
import * as input from '../../lib/orders/checkout-input'
import * as records from '../../lib/orders/checkout-records'
import * as source from '../../lib/orders/checkout-source'
import * as snapshot from '../../lib/orders/checkout-snapshot'
import * as payment from '../../lib/orders/checkout-payment'
import * as pricing from '../../lib/orders/pricing'
import * as breakdown from '../../lib/orders/pricing-breakdown'
import * as orderInsert from '../../lib/orders/order-insert'
import * as templates from '../../lib/email/templates'
import type { CheckoutQuote } from '../../lib/orders/checkout-quote'
import { loadIsolatedRoute } from './isolated-route'
import { createRecordingSupabase, fakeAuth, fakeNextServer } from './checkout-fakes'
import type { QueryPlan, TestResponse, TestRouteHandler } from './checkout-fakes'
import { CUSTOMER_ID, NOW, PAYMENT_ID, USER_ID } from './checkout-data'

export interface FakePayment {
  id: string
  amount: number
  amount_capturable: number
  currency: string
  capture_method: string
  status: string
  customer: string
  metadata: Record<string, string>
  client_secret: string
  next_action: unknown
}

export function authorizedPayment(quote: CheckoutQuote): FakePayment {
  return {
    id: PAYMENT_ID, amount: quote.snapshot.amountCents, amount_capturable: quote.snapshot.amountCents,
    currency: 'usd', capture_method: 'manual', status: 'requires_capture', customer: CUSTOMER_ID,
    metadata: {
      user_id: USER_ID, checkout_version: '1', checkout_digest: quote.snapshot.digest,
      record_count: String(quote.snapshot.recordCount),
    },
    client_secret: 'pi_test_checkout_secret_fake', next_action: null,
  }
}

export class FakeStripeError extends Error {}

interface StripeCall { method: string; args: unknown[] }

export interface RouteOptions {
  payment?: FakePayment
  confirmation?: FakePayment
  userId?: string | null
  stripeError?: Partial<Record<'create' | 'retrieve' | 'attach' | 'confirm' | 'customer', Error>>
  emailResult?: boolean
  proof?: { ok: boolean; proofUrl?: string; error?: string }
}

function realQuoteModule() {
  const config = loadIsolatedRoute<typeof import('../../lib/orders/pricing-config')>(
    'lib/orders/pricing-config.ts', {
      'server-only': {}, './checkout-errors': errors, './pricing': pricing,
    },
  )
  const validation = loadIsolatedRoute<typeof import('../../lib/orders/checkout-validation')>(
    'lib/orders/checkout-validation.ts', {
      zod: { z }, './checkout-errors': errors, './checkout-records': records,
      './checkout-source': source, './checkout-snapshot': snapshot,
    }, { env: { NODE_ENV: 'production' } },
  )
  return loadIsolatedRoute<typeof import('../../lib/orders/checkout-quote')>(
    'lib/orders/checkout-quote.ts', {
      './pricing': pricing, './pricing-config': config, './pricing-breakdown': breakdown,
      './checkout-errors': errors, './checkout-input': input, './checkout-snapshot': snapshot,
      './checkout-validation': validation,
    },
  )
}

/** Every route uses its real quote pipeline. Only external effects are faked. */
export function checkoutRoute(
  route: 'intent' | 'authorize' | 'submit' | 'pricing',
  plans: readonly QueryPlan[],
  options: RouteOptions = {},
) {
  const db = createRecordingSupabase(plans)
  const stripeCalls: StripeCall[] = []
  const effects = {
    emails: [] as { to: unknown; content: templates.EmailContent }[],
    proofs: [] as { orderId: string; userId: string }[],
    emailLookups: [] as string[],
  }
  function record(method: string, args: unknown[]): void {
    stripeCalls.push({ method, args: structuredClone(args) })
  }
  function result(): FakePayment {
    if (!options.payment) throw new Error('Configure the fake Stripe payment result')
    return structuredClone(options.payment)
  }
  class Stripe {
    static errors = { StripeError: FakeStripeError }
    constructor(key: unknown) { assert.equal(key, 'sk_test_isolated') }
    customers = {
      create: async (...args: unknown[]) => {
        record('customers.create', args)
        if (options.stripeError?.customer) throw options.stripeError.customer
        return { id: CUSTOMER_ID }
      },
    }
    paymentMethods = {
      attach: async (...args: unknown[]) => {
        record('paymentMethods.attach', args)
        if (options.stripeError?.attach) throw options.stripeError.attach
        return { id: 'pm_test_checkout' }
      },
    }
    paymentIntents = {
      create: async (...args: unknown[]) => {
        record('paymentIntents.create', args)
        if (options.stripeError?.create) throw options.stripeError.create
        return { id: PAYMENT_ID, client_secret: 'pi_test_checkout_secret_fake' }
      },
      retrieve: async (...args: unknown[]) => {
        record('paymentIntents.retrieve', args)
        if (options.stripeError?.retrieve) throw options.stripeError.retrieve
        return result()
      },
      confirm: async (...args: unknown[]) => {
        record('paymentIntents.confirm', args)
        if (options.stripeError?.confirm) throw options.stripeError.confirm
        return options.confirmation ? structuredClone(options.confirmation) : result()
      },
    }
  }
  const file = route === 'submit' || route === 'pricing'
    ? `app/api/orders/${route}/route.ts`
    : `app/api/payments/${route}/route.ts`
  const loaded = loadIsolatedRoute<{ POST: TestRouteHandler }>(file, {
    'next/server': fakeNextServer,
    zod: { z },
    stripe: Stripe,
    '@/lib/auth/middleware': fakeAuth(options.userId === undefined ? USER_ID : options.userId),
    '@/utils/supabase/service': { createClient: () => db.client },
    '@/lib/orders/checkout-quote': realQuoteModule(),
    '@/lib/orders/checkout-input': input,
    '@/lib/orders/checkout-payment': payment,
    '@/lib/orders/checkout-errors': errors,
    '@/lib/orders/order-insert': orderInsert,
    '@/lib/email/templates': templates,
    '@/lib/email': {
      trySendEmail: async (to: unknown, content: templates.EmailContent) => {
        effects.emails.push({ to, content: structuredClone(content) })
        return options.emailResult ?? true
      },
    },
    '@/lib/orders/generate-proof': {
      getUserEmail: async (userId: string) => {
        effects.emailLookups.push(userId)
        return 'customer@example.test'
      },
      generateProofForOrder: async (orderId: string, userId: string) => {
        effects.proofs.push({ orderId, userId })
        return options.proof ?? { ok: true, proofUrl: 'https://yls.test/fake-proof.pdf' }
      },
    },
  }, {
    env: { STRIPE_SECRET_KEY: 'sk_test_isolated', NODE_ENV: 'production', NEXT_PUBLIC_APP_URL: 'https://yls.test' },
    now: NOW,
  })

  return {
    post: loaded.POST, db, stripeCalls, effects,
    assertNoEffects(): void {
      assert.deepEqual(stripeCalls.filter(call => call.method !== 'paymentIntents.retrieve'), [])
      assert.deepEqual(effects, { emails: [], proofs: [], emailLookups: [] })
      db.assertComplete()
    },
  }
}

export async function responseBody(response: TestResponse): Promise<Record<string, unknown>> {
  const body = await response.json()
  assert.ok(body !== null && typeof body === 'object' && !Array.isArray(body))
  return body as Record<string, unknown>
}

export function profilePlan(customerId: string | null = CUSTOMER_ID): QueryPlan {
  return {
    table: 'user_profiles',
    operations: [
      { method: 'select', args: ['stripe_customer_id'] },
      { method: 'eq', args: ['user_id', USER_ID] },
      { method: 'single', args: [] },
    ],
    result: { data: { stripe_customer_id: customerId }, error: null },
  }
}

export function duplicatePlan(existing = false): QueryPlan {
  return {
    table: 'orders',
    operations: [
      { method: 'select', args: ['id'] },
      { method: 'eq', args: ['stripe_payment_intent_id', PAYMENT_ID] },
      { method: 'limit', args: [1] },
      { method: 'maybeSingle', args: [] },
    ],
    result: { data: existing ? { id: 'existing-order' } : null, error: null },
  }
}
