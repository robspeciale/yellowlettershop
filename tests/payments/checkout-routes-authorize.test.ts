import { describe, it } from 'mocha'
import { strict as assert } from 'node:assert'
import { checkoutFixture, CUSTOMER_ID, OTHER_USER_ID, PAYMENT_ID } from '../helpers/checkout-data'
import { authorizedPayment, checkoutRoute, FakeStripeError, responseBody } from '../helpers/checkout-route'
import { jsonRequest } from '../helpers/checkout-fakes'

function authorizeBody(orderState: Record<string, unknown>) {
  return { paymentIntentId: PAYMENT_ID, paymentMethodId: 'pm_test_checkout', orderState }
}

describe('checkout authorization route with real server quote', () => {
  it('verifies the quote before attaching a card and confirming the hold', async () => {
    const fixture = checkoutFixture()
    const confirmed = authorizedPayment(fixture.quote)
    const route = checkoutRoute('authorize', fixture.plans, {
      payment: { ...confirmed, status: 'requires_payment_method', amount_capturable: 0 },
      confirmation: confirmed,
    })
    const response = await route.post(jsonRequest(authorizeBody(fixture.state)))
    assert.equal(response.status, 200)
    assert.deepEqual(await responseBody(response), { status: 'succeeded', paymentIntentId: PAYMENT_ID })
    assert.deepEqual(route.stripeCalls, [
      { method: 'paymentIntents.retrieve', args: [PAYMENT_ID] },
      { method: 'paymentMethods.attach', args: ['pm_test_checkout', { customer: CUSTOMER_ID }] },
      { method: 'paymentIntents.confirm', args: [PAYMENT_ID, {
        payment_method: 'pm_test_checkout', return_url: 'https://yls.test/orders/payment-return',
      }] },
    ])
    assert.deepEqual(route.effects, { emails: [], proofs: [], emailLookups: [] })
    route.db.assertComplete()
  })

  it('returns the card verification action without submitting an order', async () => {
    const fixture = checkoutFixture()
    const payment = authorizedPayment(fixture.quote)
    const nextAction = { type: 'use_stripe_sdk', use_stripe_sdk: { type: 'three_d_secure_2' } }
    const route = checkoutRoute('authorize', fixture.plans, {
      payment: { ...payment, status: 'requires_payment_method', amount_capturable: 0 },
      confirmation: { ...payment, status: 'requires_action', amount_capturable: 0, next_action: nextAction },
    })
    const response = await route.post(jsonRequest(authorizeBody(fixture.state)))
    assert.equal(response.status, 200)
    assert.deepEqual(await responseBody(response), {
      status: 'requires_action', clientSecret: payment.client_secret, nextAction,
    })
    assert.deepEqual(route.effects, { emails: [], proofs: [], emailLookups: [] })
    route.db.assertComplete()
  })

  for (const [label, change, status] of [
    ['wrong currency', { currency: 'eur' }, 402],
    ['automatic capture', { capture_method: 'automatic' }, 402],
    ['one cent less', { amount: 235 }, 402],
    ['one cent more', { amount: 237 }, 402],
  ] as const) {
    it(`rejects ${label} before card attachment`, async () => {
      const fixture = checkoutFixture()
      const route = checkoutRoute('authorize', fixture.plans, {
        payment: { ...authorizedPayment(fixture.quote), ...change },
      })
      const response = await route.post(jsonRequest(authorizeBody(fixture.state)))
      assert.equal(response.status, status)
      assert.deepEqual(route.stripeCalls.map(call => call.method), ['paymentIntents.retrieve'])
      route.assertNoEffects()
    })
  }

  for (const [label, metadata, status] of [
    ['another user', { user_id: OTHER_USER_ID }, 403],
    ['missing owner', { user_id: '' }, 403],
    ['old checkout version', { checkout_version: '0' }, 409],
    ['stale checkout hash', { checkout_digest: 'f'.repeat(64) }, 409],
  ] as const) {
    it(`rejects ${label} before confirming the payment`, async () => {
      const fixture = checkoutFixture()
      const payment = authorizedPayment(fixture.quote)
      const route = checkoutRoute('authorize', fixture.plans, {
        payment: { ...payment, metadata: { ...payment.metadata, ...metadata } },
      })
      const response = await route.post(jsonRequest(authorizeBody(fixture.state)))
      assert.equal(response.status, status)
      route.assertNoEffects()
    })
  }

  it('detects changed validated addresses even when the price and count stay equal', async () => {
    const fixture = checkoutFixture()
    const validated = fixture.job.validated_records as { standardized_address: { address_line_1: string } }[]
    validated[0].standardized_address.address_line_1 = '1 DIFFERENT VERIFIED STREET'
    const route = checkoutRoute('authorize', fixture.plans, { payment: authorizedPayment(fixture.quote) })
    const response = await route.post(jsonRequest(authorizeBody(fixture.state)))
    assert.equal(response.status, 409)
    route.assertNoEffects()
  })

  it('rejects a previous price after current database rates change', async () => {
    const old = checkoutFixture()
    const current = checkoutFixture({ printingCents: 60 })
    const route = checkoutRoute('authorize', current.plans, { payment: authorizedPayment(old.quote) })
    const response = await route.post(jsonRequest(authorizeBody(current.state)))
    assert.equal(response.status, 402)
    route.assertNoEffects()
  })

  it('does not retrieve a payment before address validation is available', async () => {
    const fixture = checkoutFixture()
    delete fixture.state.addressValidation
    delete fixture.state.accuzipValidation
    const route = checkoutRoute('authorize', [])
    const response = await route.post(jsonRequest(authorizeBody(fixture.state)))
    assert.equal(response.status, 409)
    assert.deepEqual(route.stripeCalls, [])
    route.assertNoEffects()
  })

  it('does not attach or confirm a payment that cannot be retrieved', async () => {
    const fixture = checkoutFixture()
    const route = checkoutRoute('authorize', fixture.plans, {
      stripeError: { retrieve: new FakeStripeError('private provider detail') },
    })
    const response = await route.post(jsonRequest(authorizeBody(fixture.state)))
    assert.equal(response.status, 404)
    assert.doesNotMatch(String((await responseBody(response)).error), /private provider detail/)
    route.assertNoEffects()
  })

  it('stops before confirmation when card attachment fails', async () => {
    const fixture = checkoutFixture()
    const route = checkoutRoute('authorize', fixture.plans, {
      payment: authorizedPayment(fixture.quote),
      stripeError: { attach: new FakeStripeError('private card detail') },
    })
    const response = await route.post(jsonRequest(authorizeBody(fixture.state)))
    assert.equal(response.status, 400)
    assert.deepEqual(route.stripeCalls.map(call => call.method), [
      'paymentIntents.retrieve', 'paymentMethods.attach',
    ])
    assert.doesNotMatch(String((await responseBody(response)).error), /private card detail/)
    assert.deepEqual(route.effects, { emails: [], proofs: [], emailLookups: [] })
    route.db.assertComplete()
  })

  it('rejects missing payment identifiers without querying services', async () => {
    const route = checkoutRoute('authorize', [])
    const response = await route.post(jsonRequest({ orderState: checkoutFixture().state }))
    assert.equal(response.status, 400)
    route.assertNoEffects()
  })
})
