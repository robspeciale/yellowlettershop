import { describe, it } from 'mocha'
import { strict as assert } from 'node:assert'
import { buildOrderInsert, type OrderInsert } from '../../lib/orders/order-insert'
import { readCheckoutSnapshot } from '../../lib/orders/checkout-snapshot'
import {
  checkoutFixture, listAccessPlan, NOW, ORDER_ID, OTHER_USER_ID, PAYMENT_ID, USER_ID,
  type CheckoutFixture,
} from '../helpers/checkout-data'
import { authorizedPayment, checkoutRoute, duplicatePlan, FakeStripeError, responseBody } from '../helpers/checkout-route'
import { jsonRequest, type QueryPlan, type QueryResult } from '../helpers/checkout-fakes'

function insertPlan(fixture: CheckoutFixture, result: QueryResult = {
  data: { id: ORDER_ID }, error: null,
}): QueryPlan {
  const insert = buildOrderInsert(fixture.state, USER_ID, {
    paymentIntentId: PAYMENT_ID, amountAuthorized: fixture.quote.snapshot.amountCents / 100,
  }, new Date(NOW).toISOString(), fixture.quote)
  return {
    table: 'orders',
    operations: [
      { method: 'insert', args: [insert] },
      { method: 'select', args: ['id'] },
      { method: 'single', args: [] },
    ],
    result,
  }
}

describe('checkout submission route with real server quote', () => {
  for (const savedList of [false, true]) {
    it(`stores the trusted ${savedList ? 'saved-list' : 'inline'} price, count, and recipient snapshot`, async () => {
      const fixture = checkoutFixture({ savedList })
      fixture.state.pricing = { totalPrice: 0.01, pricePerPiece: 0.01 }
      fixture.state.checkout = { amountCents: 1, recordCount: 1, digest: 'forged' }
      const route = checkoutRoute('submit', [...fixture.plans, duplicatePlan(), insertPlan(fixture)], {
        payment: authorizedPayment(fixture.quote),
      })
      const response = await route.post(jsonRequest({ orderState: fixture.state }))
      assert.equal(response.status, 200)
      assert.deepEqual(await responseBody(response), {
        orderId: ORDER_ID, status: 'submitted', proofUrl: 'https://yls.test/fake-proof.pdf',
      })
      const write = route.db.calls.find(call => call.operations[0]?.method === 'insert')!
      const stored = write.operations[0].args[0] as OrderInsert
      assert.equal(stored.checkout_version, 1)
      assert.equal(stored.created_by, USER_ID)
      assert.equal(stored.record_count, 2)
      assert.equal(stored.total_cost, 2.36)
      assert.equal(stored.cost_per_piece, 1.18)
      assert.equal(stored.amount_authorized, 2.36)
      assert.equal(stored.stripe_payment_intent_id, PAYMENT_ID)
      assert.equal(stored.payment_status, 'authorized')
      assert.equal(stored.submitted_at, '2026-08-30T12:00:00.000Z')
      assert.deepEqual(readCheckoutSnapshot(stored), fixture.quote.snapshot)
      const state = stored.metadata.order_state as Record<string, unknown>
      assert.deepEqual(state.pricing, fixture.quote.pricing)
      assert.deepEqual(state.payment, { paymentIntentId: PAYMENT_ID, amount: 2.36, status: 'authorized' })
      assert.deepEqual(state.addressValidation, {
        orderId: fixture.quote.snapshot.validationJobId, totalRecords: 3,
        deliverableRecords: 2, undeliverableRecords: 1,
      })
      assert.equal((state.listData as Record<string, unknown>).totalRecords, 2)
      assert.deepEqual(state.listData, (state.dataAndMapping as Record<string, unknown>).listData)
      assert.equal((state.listData as Record<string, unknown>).manualRecords, undefined)
      assert.equal(route.effects.emails.length, 1)
      assert.equal(route.effects.emails[0].to, 'customer@example.test')
      assert.match(route.effects.emails[0].content.text, /\$2\.36/)
      assert.match(route.effects.emails[0].content.text, /received for 2 mail pieces\./)
      assert.doesNotMatch(route.effects.emails[0].content.text, /\$0\.01/)
      assert.deepEqual(route.effects.emailLookups, [USER_ID])
      assert.deepEqual(route.effects.proofs, [{ orderId: ORDER_ID, userId: USER_ID }])
      assert.deepEqual(route.stripeCalls, [{ method: 'paymentIntents.retrieve', args: [PAYMENT_ID] }])
      route.db.assertComplete()
    })
  }

  for (const [label, change] of [
    ['a one-cent underpayment', { amount: 235 }],
    ['a one-cent overpayment', { amount: 237 }],
    ['a different currency', { currency: 'eur' }],
    ['automatic capture', { capture_method: 'automatic' }],
    ['a partially capturable amount', { amount_capturable: 235 }],
    ['an unconfirmed payment', { status: 'requires_payment_method' }],
    ['an already captured payment', { status: 'succeeded' }],
    ['a canceled payment', { status: 'canceled' }],
  ] as const) {
    it(`rejects ${label} without an order, email, or proof`, async () => {
      const fixture = checkoutFixture()
      const route = checkoutRoute('submit', fixture.plans, {
        payment: { ...authorizedPayment(fixture.quote), ...change },
      })
      const response = await route.post(jsonRequest({ orderState: fixture.state }))
      assert.equal(response.status, 402)
      route.assertNoEffects()
    })
  }

  for (const [label, metadata, status] of [
    ['another user', { user_id: OTHER_USER_ID }, 403],
    ['missing owner metadata', { user_id: '' }, 403],
    ['an old checkout version', { checkout_version: '0' }, 409],
    ['an old recipient hash', { checkout_digest: 'f'.repeat(64) }, 409],
  ] as const) {
    it(`rejects ${label} without writing an order`, async () => {
      const fixture = checkoutFixture()
      const payment = authorizedPayment(fixture.quote)
      const route = checkoutRoute('submit', fixture.plans, {
        payment: { ...payment, metadata: { ...payment.metadata, ...metadata } },
      })
      const response = await route.post(jsonRequest({ orderState: fixture.state }))
      assert.equal(response.status, status)
      route.assertNoEffects()
    })
  }

  it('rejects an authorization made before current prices changed', async () => {
    const old = checkoutFixture()
    const current = checkoutFixture({ printingCents: 60 })
    const route = checkoutRoute('submit', current.plans, { payment: authorizedPayment(old.quote) })
    const response = await route.post(jsonRequest({ orderState: current.state }))
    assert.equal(response.status, 402)
    route.assertNoEffects()
  })

  it('rejects an authorization made before the protected deliverable count changed', async () => {
    const old = checkoutFixture()
    const current = checkoutFixture({ deliverableCount: 3 })
    const route = checkoutRoute('submit', current.plans, { payment: authorizedPayment(old.quote) })
    const response = await route.post(jsonRequest({ orderState: current.state }))
    assert.equal(response.status, 402)
    route.assertNoEffects()
  })

  it('rechecks mailing-list access before retrieving the authorization', async () => {
    const fixture = checkoutFixture({ savedList: true })
    const route = checkoutRoute('submit', [fixture.plans[0], listAccessPlan(OTHER_USER_ID)])
    const response = await route.post(jsonRequest({ orderState: fixture.state }))
    assert.equal(response.status, 403)
    assert.deepEqual(route.stripeCalls, [])
    route.assertNoEffects()
  })

  it('rejects a missing payment before reading address records', async () => {
    const fixture = checkoutFixture()
    delete fixture.state.payment
    const route = checkoutRoute('submit', [])
    const response = await route.post(jsonRequest({ orderState: fixture.state }))
    assert.equal(response.status, 400)
    route.assertNoEffects()
  })

  it('rejects a missing stored validation job before Stripe access', async () => {
    const fixture = checkoutFixture()
    fixture.plans[0].result.data = null
    const route = checkoutRoute('submit', fixture.plans.slice(0, 1))
    const response = await route.post(jsonRequest({ orderState: fixture.state }))
    assert.equal(response.status, 409)
    assert.deepEqual(route.stripeCalls, [])
    route.assertNoEffects()
  })

  it('stops safely when Stripe cannot verify the payment', async () => {
    const fixture = checkoutFixture()
    const route = checkoutRoute('submit', fixture.plans, {
      stripeError: { retrieve: new FakeStripeError('private provider detail') },
    })
    const response = await route.post(jsonRequest({ orderState: fixture.state }))
    assert.equal(response.status, 402)
    assert.doesNotMatch(String((await responseBody(response)).error), /private provider detail/)
    route.assertNoEffects()
  })

  it('rejects an existing use of the payment without sending duplicate email', async () => {
    const fixture = checkoutFixture()
    const route = checkoutRoute('submit', [...fixture.plans, duplicatePlan(true)], {
      payment: authorizedPayment(fixture.quote),
    })
    const response = await route.post(jsonRequest({ orderState: fixture.state }))
    assert.equal(response.status, 409)
    route.assertNoEffects()
  })

  it('stops when the duplicate-payment check fails', async () => {
    const fixture = checkoutFixture()
    const duplicate = duplicatePlan()
    duplicate.result.error = { message: 'private duplicate check detail' }
    const route = checkoutRoute('submit', [...fixture.plans, duplicate], {
      payment: authorizedPayment(fixture.quote),
    })
    const response = await route.post(jsonRequest({ orderState: fixture.state }))
    assert.equal(response.status, 503)
    assert.doesNotMatch(String((await responseBody(response)).error), /private duplicate check detail/)
    route.assertNoEffects()
  })

  for (const [code, status] of [['23505', 409], ['XX000', 503]] as const) {
    it(`returns ${status} for insert error ${code} without email or proof`, async () => {
      const fixture = checkoutFixture()
      const save = insertPlan(fixture, { data: null, error: { code, message: 'private insert detail' } })
      const route = checkoutRoute('submit', [...fixture.plans, duplicatePlan(), save], {
        payment: authorizedPayment(fixture.quote),
      })
      const response = await route.post(jsonRequest({ orderState: fixture.state }))
      assert.equal(response.status, status)
      assert.doesNotMatch(String((await responseBody(response)).error), /private insert detail/)
      route.assertNoEffects()
    })
  }

  it('keeps the submitted order when optional email and proof work report failure', async () => {
    const fixture = checkoutFixture()
    const route = checkoutRoute('submit', [...fixture.plans, duplicatePlan(), insertPlan(fixture)], {
      payment: authorizedPayment(fixture.quote), emailResult: false,
      proof: { ok: false, error: 'Fake proof unavailable' },
    })
    const response = await route.post(jsonRequest({ orderState: fixture.state }))
    assert.equal(response.status, 200)
    assert.deepEqual(await responseBody(response), { orderId: ORDER_ID, status: 'submitted', proofUrl: null })
    assert.equal(route.effects.emails.length, 1)
    assert.equal(route.effects.proofs.length, 1)
    assert.deepEqual(route.stripeCalls.map(call => call.method), ['paymentIntents.retrieve'])
    route.db.assertComplete()
  })
})
