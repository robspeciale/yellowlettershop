import { describe, it } from 'mocha'
import { strict as assert } from 'node:assert'
import {
  checkoutFixture, CUSTOMER_ID, OTHER_USER_ID, PAYMENT_ID, USER_ID, listAccessPlan, mailingOptions,
} from '../helpers/checkout-data'
import { checkoutRoute, FakeStripeError, profilePlan, responseBody } from '../helpers/checkout-route'
import { jsonRequest } from '../helpers/checkout-fakes'

describe('checkout payment intent route with real server quote', () => {
  for (const savedList of [false, true]) {
    it(`prices protected deliverable records for ${savedList ? 'saved lists' : 'inline records'}`, async () => {
      const fixture = checkoutFixture({ savedList })
      delete fixture.state.pricing
      const route = checkoutRoute('intent', [...fixture.plans, profilePlan()])
      const response = await route.post(jsonRequest({ orderState: fixture.state }))
      assert.equal(response.status, 200)
      assert.deepEqual(await responseBody(response), {
        paymentIntentId: PAYMENT_ID, clientSecret: 'pi_test_checkout_secret_fake',
        amount: 2.36, customerId: CUSTOMER_ID,
      })
      assert.equal(route.stripeCalls.length, 1)
      const call = route.stripeCalls[0]
      assert.equal(call.method, 'paymentIntents.create')
      const request = call.args[0] as Record<string, unknown>
      assert.equal(request.amount, 236)
      assert.equal(request.currency, 'usd')
      assert.equal(request.capture_method, 'manual')
      assert.deepEqual(request.payment_method_types, ['card'])
      assert.deepEqual(request.metadata, {
        user_id: USER_ID, order_type: 'direct_mail', service_level: 'full_service',
        record_count: '2', checkout_version: '1', checkout_digest: fixture.quote.snapshot.digest,
      })
      assert.deepEqual(route.effects, { emails: [], proofs: [], emailLookups: [] })
      route.db.assertComplete()
    })
  }

  for (const amount of [0.01, 2.35, 2.37]) {
    it(`rejects the supplied amount ${amount} before Stripe`, async () => {
      const fixture = checkoutFixture()
      const route = checkoutRoute('intent', fixture.plans)
      const response = await route.post(jsonRequest({ orderState: fixture.state, amount }))
      assert.equal(response.status, 409)
      assert.match(String((await responseBody(response)).error), /price changed/i)
      route.assertNoEffects()
    })
  }

  it('uses the current explicit display amount when duplicate wizard pricing is stale', async () => {
    const fixture = checkoutFixture()
    fixture.state.pricing = { totalPrice: 0.01 }
    const route = checkoutRoute('intent', [...fixture.plans, profilePlan()])
    const response = await route.post(jsonRequest({ orderState: fixture.state, amount: 2.36 }))
    assert.equal(response.status, 200)
    assert.equal((await responseBody(response)).amount, 2.36)
    assert.equal((route.stripeCalls[0].args[0] as Record<string, unknown>).amount, 236)
    route.db.assertComplete()
  })

  it('rejects a forged displayed price when no explicit amount is supplied', async () => {
    const fixture = checkoutFixture()
    fixture.state.pricing = { totalPrice: 0.01 }
    const route = checkoutRoute('intent', fixture.plans)
    const response = await route.post(jsonRequest({ orderState: fixture.state }))
    assert.equal(response.status, 409)
    route.assertNoEffects()
  })

  for (const options of [
    { ...mailingOptions, includePostage: false },
    { ...mailingOptions, postageType: undefined },
  ]) {
    it('rejects full-service mailing without both postage settings before any query', async () => {
      const fixture = checkoutFixture()
      fixture.state.mailingOptions = options
      const route = checkoutRoute('intent', [])
      const response = await route.post(jsonRequest({ orderState: fixture.state }))
      assert.equal(response.status, 400)
      route.assertNoEffects()
    })
  }

  for (const formatId of ['postcard_6x9', 'postcard_6x11', 'letter_8_5x11']) {
    it(`rejects design format ${formatId} priced as a 4x6 postcard`, async () => {
      const fixture = checkoutFixture()
      fixture.state.designAndContent = { design: { designJson: { formatId } } }
      const route = checkoutRoute('intent', [])
      const response = await route.post(jsonRequest({ orderState: fixture.state }))
      assert.equal(response.status, 400)
      route.assertNoEffects()
    })
  }

  for (const postageType of ['first_class_discounted', 'standard']) {
    it(`binds ${postageType} below 200 records to the billed Forever postage`, async () => {
      const fixture = checkoutFixture()
      fixture.state.mailingOptions = { ...mailingOptions, postageType }
      const route = checkoutRoute('intent', [...fixture.plans, profilePlan()])
      const response = await route.post(jsonRequest({ orderState: fixture.state }))
      assert.equal(response.status, 200)
      const request = route.stripeCalls[0].args[0] as { amount: number; metadata: Record<string, string> }
      assert.equal(request.amount, 236)
      assert.equal(request.metadata.checkout_digest, fixture.quote.snapshot.digest)
      route.db.assertComplete()
    })
  }

  for (const amount of [0, -1, null, '0.01']) {
    it(`rejects invalid amount ${JSON.stringify(amount)} before database access`, async () => {
      const route = checkoutRoute('intent', [])
      const response = await route.post(jsonRequest({ orderState: checkoutFixture().state, amount }))
      assert.equal(response.status, 400)
      route.assertNoEffects()
    })
  }

  it('requires a stored validation job instead of browser summary counts', async () => {
    const fixture = checkoutFixture()
    fixture.state.addressValidation = { deliverableRecords: 2 }
    fixture.state.accuzipValidation = { deliverableRecords: 2 }
    const route = checkoutRoute('intent', [])
    const response = await route.post(jsonRequest({ orderState: fixture.state }))
    assert.equal(response.status, 409)
    route.assertNoEffects()
  })

  it('rejects a missing protected validation row', async () => {
    const fixture = checkoutFixture()
    fixture.plans[0].result.data = null
    const route = checkoutRoute('intent', fixture.plans.slice(0, 1))
    const response = await route.post(jsonRequest({ orderState: fixture.state }))
    assert.equal(response.status, 409)
    route.assertNoEffects()
  })

  it('rejects a validation job that belongs to another user', async () => {
    const fixture = checkoutFixture()
    fixture.job.user_id = OTHER_USER_ID
    const route = checkoutRoute('intent', fixture.plans.slice(0, 1))
    const response = await route.post(jsonRequest({ orderState: fixture.state }))
    assert.equal(response.status, 403)
    route.assertNoEffects()
  })

  it('checks list access before reading records or contacting Stripe', async () => {
    const fixture = checkoutFixture({ savedList: true })
    const route = checkoutRoute('intent', [fixture.plans[0], listAccessPlan(OTHER_USER_ID)])
    const response = await route.post(jsonRequest({ orderState: fixture.state }))
    assert.equal(response.status, 403)
    route.assertNoEffects()
  })

  it('does not use default prices when the live price read fails', async () => {
    const fixture = checkoutFixture()
    fixture.plans.at(-1)!.result = { data: null, error: { message: 'private database detail' } }
    const route = checkoutRoute('intent', fixture.plans)
    const response = await route.post(jsonRequest({ orderState: fixture.state }))
    assert.equal(response.status, 503)
    assert.equal((await responseBody(response)).error, 'Current pricing is unavailable. Try again later.')
    route.assertNoEffects()
  })

  it('uses a database price override instead of the browser price', async () => {
    const fixture = checkoutFixture({ printingCents: 60 })
    const route = checkoutRoute('intent', [...fixture.plans, profilePlan()])
    const response = await route.post(jsonRequest({ orderState: fixture.state }))
    assert.equal(response.status, 200)
    assert.equal((await responseBody(response)).amount, 2.66)
    assert.equal((route.stripeCalls[0].args[0] as Record<string, unknown>).amount, 266)
    route.db.assertComplete()
  })

  it('rejects an outdated displayed price after a database rate change', async () => {
    const fixture = checkoutFixture({ printingCents: 60 })
    fixture.state.pricing = { totalPrice: 2.36 }
    const route = checkoutRoute('intent', fixture.plans)
    const response = await route.post(jsonRequest({ orderState: fixture.state }))
    assert.equal(response.status, 409)
    route.assertNoEffects()
  })

  it('rejects changed inline source records despite unchanged summary counts', async () => {
    const fixture = checkoutFixture()
    const data = fixture.state.dataAndMapping as { listData: { manualRecords: Record<string, unknown>[] } }
    data.listData.manualRecords[0].address_line_1 = '999 Different Street'
    const route = checkoutRoute('intent', fixture.plans.slice(0, 1))
    const response = await route.post(jsonRequest({ orderState: fixture.state }))
    assert.equal(response.status, 409)
    route.assertNoEffects()
  })

  it('stops when the payment profile cannot be read', async () => {
    const fixture = checkoutFixture()
    const profile = profilePlan()
    profile.result = { data: null, error: { message: 'private profile detail' } }
    const route = checkoutRoute('intent', [...fixture.plans, profile])
    const response = await route.post(jsonRequest({ orderState: fixture.state }))
    assert.equal(response.status, 503)
    route.assertNoEffects()
  })

  it('does not create a payment when a new customer ID cannot be saved', async () => {
    const fixture = checkoutFixture()
    const route = checkoutRoute('intent', [...fixture.plans, profilePlan(null), {
      table: 'user_profiles',
      operations: [
        { method: 'update', args: [{ stripe_customer_id: CUSTOMER_ID }] },
        { method: 'eq', args: ['user_id', USER_ID] },
      ],
      result: { data: null, error: { message: 'private update detail' } },
    }])
    const response = await route.post(jsonRequest({ orderState: fixture.state }))
    assert.equal(response.status, 503)
    assert.deepEqual(route.stripeCalls.map(call => call.method), ['customers.create'])
    assert.deepEqual(route.effects, { emails: [], proofs: [], emailLookups: [] })
    route.db.assertComplete()
  })

  it('does not expose upstream Stripe errors', async () => {
    const fixture = checkoutFixture()
    const route = checkoutRoute('intent', [...fixture.plans, profilePlan()], {
      stripeError: { create: new FakeStripeError('private Stripe detail') },
    })
    const response = await route.post(jsonRequest({ orderState: fixture.state }))
    assert.equal(response.status, 400)
    assert.doesNotMatch(String((await responseBody(response)).error), /private Stripe detail/)
    assert.deepEqual(route.effects, { emails: [], proofs: [], emailLookups: [] })
    route.db.assertComplete()
  })

  it('does not run the route for an unauthenticated request', async () => {
    const route = checkoutRoute('intent', [], { userId: null })
    const response = await route.post(jsonRequest({ orderState: checkoutFixture().state }))
    assert.equal(response.status, 401)
    route.assertNoEffects()
  })
})
