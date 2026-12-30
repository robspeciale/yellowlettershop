import { strict as assert } from 'node:assert'
import { NextRequest } from 'next/server'
import type { PricingTier } from '@/lib/admin/types'
import type { PrintProduct } from '@/lib/orders/production-check'

type Row = Record<string, unknown>
type Post = (path: string, body: Row, status: number) => Promise<Record<string, unknown>>

// Called only in the isolated checkout process, with all external services disabled.
export async function checkCatalogPricing(products: PrintProduct[], rates: Row[], post: Post,
  input: Row, estimate: Row, reads: () => number) {
  const { GET } = await import('../../app/api/orders/catalog/route')
  const catalog = async () => {
    const res = await GET(new NextRequest('http://localhost/api/orders/catalog'), {})
    assert.equal(res.status, 200)
    return (await res.json()).product
  }
  const quote = (status: number) => post('orders/pricing', input, status)
  const price = (status: number, recordCount = estimate.recordCount) =>
    post('orders/calculate-pricing', { ...estimate, recordCount }, status)
  const product = products[0]
  const expected = { format: product.format, orientation: product.orientation }
  let before = reads()
  const original = await quote(200)
  assert.equal(reads() - before, 1, 'the quote must validate and calculate from one rate read')
  before = reads()
  assert.equal((await price(200)).total, original.totalPrice)
  assert.equal(reads() - before, 1, 'the estimate must use one rate read')

  products.unshift({ ...product, format: 'postcard_6x9' })
  assert.deepEqual(await catalog(), expected, 'skip a size with no active rate')
  rates.push({ ...rates[0], key: 'postcard_6x9' })
  products[0] = { ...products[0], vendor: 'inactive' }
  assert.deepEqual(await catalog(), expected, 'skip an inactive printer')
  rates.pop()
  products[0] = { ...product, finish: 'gloss', revision: 'other' }
  await quote(409)
  await price(409)
  assert.equal(await catalog(), null, 'stock and finish must have distinct printer instructions')
  products[0] = { ...products[0], printerInstructions: 'Synthetic gloss variant' }
  assert.equal((await quote(200)).quoteRevision, original.quoteRevision)
  products[0] = { ...product, revision: 'ambiguous' }
  await quote(409)
  await price(409)
  assert.equal(await catalog(), null)
  products.shift()

  for (const printerInstructions of [undefined, '  ', 'x'.repeat(501)]) {
    products[0] = { ...product, printerInstructions }
    await quote(409)
    await price(409)
    assert.equal(await catalog(), null)
  }
  products[0] = product

  for (let index = 0; index < rates.length; index++) {
    const row = rates.splice(index, 1)[0]
    await quote(409)
    await price(409)
    assert.equal(await catalog(), null)
    rates.splice(index, 0, row)
  }
  const print = rates[0]
  for (const change of [{ is_active: false }, { pricing_model: 'flat' }, { unit_amount: null },
    { unit_amount: 0 }, { unit_amount: 1.2 }, { unit_amount: -1 }]) {
    rates[0] = { ...print, ...change }
    await price(409)
    await quote(409)
  }
  rates[0] = print
  rates.push(print)
  await quote(409)
  rates.pop()

  const order = input.orderState as Row
  order.approval = { termsAccepted: true, designLocked: true, quoteRevision: original.quoteRevision }
  const requireReview = async () => {
    const updated = await quote(200)
    assert.notEqual(updated.quoteRevision, original.quoteRevision)
    assert.equal((await price(200)).total, updated.totalPrice)
    await post('payments/intent', input, 409)
  }
  rates[0] = { ...print, unit_amount: Number(print.unit_amount) + 1 }
  await requireReview()
  rates[0] = print
  products[0] = { ...product, revision: 'changed' }
  await requireReview()
  delete order.approval

  products[0] = { ...product, maximum: 1000 }
  for (const postageType of ['standard', 'first_class_discounted'] as const) {
    products.push({ ...product, postage: postageType, minimum: 1, maximum: 1000 })
    rates.push({ ...rates[1], key: postageType, unit_amount: 40 })
    for (const count of [199, 200, 249, 250]) {
      const body = { recordCount: count, mailingOptions: { ...estimate.mailingOptions as Row, postageType } }
      const result = await post('orders/calculate-pricing', body, count < 250 ? 409 : 200)
      if (count === 250) assert.equal(result.postage, 100)
    }
    products.pop()
    rates.pop()
  }
  assert.equal((await price(200, 500)).discount, null, 'no default discount')
  const tiers: PricingTier[] = [{ min: 500, max: 600, price: 5 }]
  const discount = { category: 'volume_discount', key: 'printing_discount', pricing_model: 'volume_discount',
    is_active: false, tier_config: tiers }
  rates.push(discount)
  assert.equal((await price(200, 500)).discount, null)
  discount.is_active = true
  assert.equal((await price(200, 499)).discount, null)
  assert.equal((await price(200, 500)).discount, 15)
  assert.equal((await price(200, 600)).discount, 18)
  assert.equal((await price(200, 601)).discount, null)
  discount.tier_config.push({ min: 601, max: null, price: 7 })
  assert.equal((await price(200, 601)).discount, 25.24)
  discount.tier_config.pop()
  for (const tier of [{ min: 600, max: 800, price: 7 }, { min: 700, max: 600, price: 7 },
    { min: 601, max: 800, price: 101 }]) {
    discount.tier_config.push(tier)
    await price(409, 500)
    await quote(409)
    discount.tier_config.pop()
  }
  rates.pop()
  products[0] = product
  assert.equal((await quote(200)).quoteRevision, original.quoteRevision)
}
