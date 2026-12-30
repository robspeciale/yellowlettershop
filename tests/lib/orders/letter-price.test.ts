import { strict as assert } from 'assert'
import { after, before, describe, it } from 'mocha'
import type { SupabaseClient } from '@supabase/supabase-js'
import { calculatePricing } from '../../../lib/orders/pricing'
import { checkedEstimate, type EstimateRequest } from '../../../lib/orders/mailing-estimate'
import type { PrintProduct } from '../../../lib/orders/production-check'

type Loader = typeof import('../../../lib/orders/pricing-config')
let loadPricingConfig: Loader['loadPricingConfig']
let restorePaths = () => {}

// Copied from the website by hand: [smallest order, largest order, First Class, Standard].
const published = [
  [1, 249, 170, 115], [250, 499, 165, 110], [500, 749, 143, 107], [750, 999, 136, 102],
  [1000, 2499, 123, 92], [2500, 4999, 121, 91], [5000, 9999, 117, 88], [10000, 25000, 114, 85],
] as const

// Fictional database rows. The extra charges and the discount must NOT change
// a letter, because its published price already covers everything.
const row = (category: string, key: string, unit_amount: number | null, pricing_model = 'per_unit', tier_config: unknown = null) =>
  ({ category, key, pricing_model, unit_amount, tier_config, metadata: null })
const rows = (firstClass = 73) => [
  row('mail_piece', 'postcard_4x6', 45), row('paper_stock', 'standard_14pt', 9), row('finish', 'matte', 9),
  row('postage', 'first_class_forever', firstClass), row('postage', 'first_class_discounted', 60),
  row('postage', 'standard', 25), row('shipping', 'full_service', 0, 'flat'),
  row('volume_discount', 'printing_discount', null, 'volume_discount', [{ min: 500, max: null, price: 10 }]),
]
function database(data = rows()) {
  const query = { select: () => query, in: () => query, eq: async () => ({ data, error: null, count: data.length }) }
  return { from: () => query } as unknown as SupabaseClient
}
const letter = (postage: PrintProduct['postage'], format: PrintProduct['format'] = 'letter_8_5x11'): PrintProduct => ({
  revision: 'test', vendor: 'test', channel: 'email', format, orientation: 'portrait',
  stock: 'standard_14pt', finish: 'matte', postage, minimum: 1, maximum: 25000,
})
async function totalCents(product: PrintProduct, quantity: number, data = rows()) {
  const config = (await loadPricingConfig(database(data))).forProduct(product, quantity)
  if (!config) return null
  const price = calculatePricing({
    serviceLevel: 'full_service', includePostage: true, mailPieceFormat: product.format,
    paperStock: product.stock, finish: product.finish, postageType: product.postage,
  }, quantity, config)
  return Math.round(price.total * 100)
}

describe('Published Yellow Letter prices', () => {
  // pricing-config is marked "server-only". Swap that marker for Next's empty
  // stand-in so the test can load the file, then put normal loading back.
  before(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    restorePaths = (require('tsconfig-paths') as typeof import('tsconfig-paths')).register({
      baseUrl: process.cwd(),
      paths: { '@/*': ['./*'], 'server-only': ['node_modules/next/dist/compiled/server-only/empty.js'] },
    })
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    loadPricingConfig = (require('../../../lib/orders/pricing-config') as Loader).loadPricingConfig
  })
  after(() => restorePaths())

  it('charges the website price at both ends of every quantity level', async () => {
    for (const [first, last, firstClass, standard] of published) {
      for (const count of [first, last]) {
        assert.equal(await totalCents(letter('first_class_forever'), count), firstClass * count)
        // Bulk postage, both First Class and Standard, needs at least 200 letters.
        if (count >= 200) {
          assert.equal(await totalCents(letter('first_class_discounted'), count), firstClass * count)
          assert.equal(await totalCents(letter('standard'), count), standard * count)
        }
      }
    }
  })

  it('refuses Standard postage below 200 letters', async () => {
    await assert.rejects(totalCents(letter('standard'), 199), /available postage/)
    assert.equal(await totalCents(letter('standard'), 200), 115 * 200)
  })

  it('gives no price for a bad quantity or postage above the published price', async () => {
    for (const count of [0, -1, 1.5, NaN]) assert.equal(await totalCents(letter('standard'), count), null)
    assert.equal(await totalCents(letter('first_class_forever'), 1, rows(170)), null)
  })

  it('passes the order page check on the server price', async () => {
    const product = letter('standard')
    const config = (await loadPricingConfig(database())).forProduct(product, 500)
    assert.ok(config)
    const mailingOptions: EstimateRequest['mailingOptions'] = {
      serviceLevel: 'full_service', includePostage: true, mailPieceFormat: product.format,
      paperStock: product.stock, finish: product.finish, postageType: product.postage,
    }
    const request: EstimateRequest = {
      requestId: '00000000-0000-4000-8000-000000000001', orientation: 'portrait', recordCount: 500, mailingOptions,
    }
    const reply = { ...calculatePricing(mailingOptions, 500, config), requestId: request.requestId,
      selection: { ...mailingOptions, orientation: request.orientation } }
    assert.equal(checkedEstimate(reply, request)?.total, 535) // 500 letters at $1.07
  })

  it('leaves postcard prices unchanged', async () => {
    // 100 cards: 45 print + 9 paper + 9 finish + 73 postage = $1.36 each.
    assert.equal(await totalCents(letter('first_class_forever', 'postcard_4x6'), 100), 13600)
  })
})
