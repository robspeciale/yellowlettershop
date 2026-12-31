import { describe, it } from 'mocha'
import { strict as assert } from 'node:assert'
import { checkoutFixture, listAccessPlan, OTHER_USER_ID } from '../helpers/checkout-data'
import { checkoutRoute, responseBody } from '../helpers/checkout-route'
import { jsonRequest } from '../helpers/checkout-fakes'

describe('checkout displayed pricing route with real server quote', () => {
  for (const savedList of [false, true]) {
    it(`returns verified ${savedList ? 'saved-list' : 'inline'} pricing without payment effects`, async () => {
      const fixture = checkoutFixture({ savedList })
      fixture.state.pricing = { totalPrice: 0.01 }
      const route = checkoutRoute('pricing', fixture.plans)
      const response = await route.post(jsonRequest({ orderState: fixture.state }))
      assert.equal(response.status, 200)
      assert.deepEqual(await responseBody(response), {
        basePrice: 0.9, addOnServices: [], postageCharges: 1.46, shippingCharges: 0,
        taxAmount: 0, totalPrice: 2.36, pricePerPiece: 1.18,
      })
      assert.deepEqual(route.stripeCalls, [])
      route.assertNoEffects()
    })
  }

  it('uses current database rates in the displayed quote', async () => {
    const fixture = checkoutFixture({ printingCents: 60 })
    const route = checkoutRoute('pricing', fixture.plans)
    const response = await route.post(jsonRequest({ orderState: fixture.state }))
    assert.equal(response.status, 200)
    assert.deepEqual(await responseBody(response), fixture.quote.pricing)
    assert.equal(fixture.quote.pricing.totalPrice, 2.66)
    route.assertNoEffects()
  })

  it('requires authentication before reading pricing or addresses', async () => {
    const route = checkoutRoute('pricing', [], { userId: null })
    const response = await route.post(jsonRequest({ orderState: checkoutFixture().state }))
    assert.equal(response.status, 401)
    route.assertNoEffects()
  })

  it('rejects a missing order state without reading the database', async () => {
    const route = checkoutRoute('pricing', [])
    const response = await route.post(jsonRequest({}))
    assert.equal(response.status, 400)
    route.assertNoEffects()
  })

  it('rejects another user\'s list before reading its records', async () => {
    const fixture = checkoutFixture({ savedList: true })
    const route = checkoutRoute('pricing', [fixture.plans[0], listAccessPlan(OTHER_USER_ID)])
    const response = await route.post(jsonRequest({ orderState: fixture.state }))
    assert.equal(response.status, 403)
    route.assertNoEffects()
  })

  it('requires a stored validation job instead of a browser count', async () => {
    const fixture = checkoutFixture()
    fixture.plans[0].result.data = null
    const route = checkoutRoute('pricing', fixture.plans.slice(0, 1))
    const response = await route.post(jsonRequest({ orderState: fixture.state }))
    assert.equal(response.status, 409)
    route.assertNoEffects()
  })

  it('reports unavailable pricing without exposing database details', async () => {
    const fixture = checkoutFixture()
    fixture.plans.at(-1)!.result = { data: null, error: { message: 'private price table detail' } }
    const route = checkoutRoute('pricing', fixture.plans)
    const response = await route.post(jsonRequest({ orderState: fixture.state }))
    assert.equal(response.status, 503)
    assert.deepEqual(await responseBody(response), { error: 'Current pricing is unavailable. Try again later.' })
    route.assertNoEffects()
  })
})
