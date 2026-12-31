import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import type { SupabaseClient } from '@supabase/supabase-js'
import * as pricing from '../../../lib/orders/pricing'
import * as errors from '../../../lib/orders/checkout-errors'
import { createRecordingSupabase } from '../../helpers/checkout-fakes'
import { loadIsolatedRoute } from '../../helpers/isolated-route'

type ConfigModule = typeof import('../../../lib/orders/pricing-config')
const { loadPricingConfig } = loadIsolatedRoute<ConfigModule>('lib/orders/pricing-config.ts', {
  'server-only': {}, './pricing': pricing, './checkout-errors': errors,
})

function configQuery(data: unknown, error: { message: string } | null = null) {
  return createRecordingSupabase([{
    table: 'pricing_config',
    operations: [
      { method: 'select', args: ['category, key, unit_amount, tier_config, metadata, is_active'] },
      { method: 'eq', args: ['is_active', true] },
    ],
    result: { data, error },
  }])
}

const baseRow = {
  category: 'mail_piece', key: 'postcard_4x6', unit_amount: 45,
  metadata: null, tier_config: null, is_active: true,
}

describe('checkout pricing configuration', () => {
  it('loads live server rates without mutating the default schedule', async () => {
    const db = configQuery([{ ...baseRow, unit_amount: 90 }])
    const config = await loadPricingConfig(db.client as unknown as SupabaseClient, { strict: true })
    assert.equal(config.printing.postcard_4x6, 90)
    assert.equal(pricing.DEFAULT_PRICING.printing.postcard_4x6, 45)
    db.assertComplete()
  })

  it('uses established defaults only after a successful empty-table read', async () => {
    const db = configQuery([])
    const config = await loadPricingConfig(db.client as unknown as SupabaseClient, { strict: true })
    assert.deepEqual(JSON.parse(JSON.stringify(config)), pricing.DEFAULT_PRICING)
    assert.notEqual(config, pricing.DEFAULT_PRICING)
    db.assertComplete()
  })

  it('never substitutes lower defaults after a database error', async () => {
    const db = configQuery(null, { message: 'private database diagnostic' })
    await assert.rejects(loadPricingConfig(db.client as unknown as SupabaseClient, { strict: true }),
      (error: unknown) => error instanceof errors.CheckoutError && error.status === 503 && !error.message.includes('private'))
    db.assertComplete()
  })

  it('retains the old fallback for non-checkout estimate callers', async () => {
    const db = configQuery(null, { message: 'offline' })
    assert.equal(await loadPricingConfig(db.client as unknown as SupabaseClient), pricing.DEFAULT_PRICING)
    db.assertComplete()
  })

  for (const amount of [-1, 1.5, NaN, Infinity, '45', null]) {
    it(`rejects invalid cents ${String(amount)}`, async () => {
      const db = configQuery([{ ...baseRow, unit_amount: amount }])
      await assert.rejects(loadPricingConfig(db.client as unknown as SupabaseClient, { strict: true }), /pricing is unavailable/)
      db.assertComplete()
    })
  }

  for (const tiers of [null, [], [{ min: 0, price: 10 }], [{ min: 500, price: 101 }],
    [{ min: 1.5, price: 10 }], [{ min: 500, price: -1 }], [{ min: 500, price: 5 }, { min: 500, price: 10 }]]) {
    it(`rejects invalid discount tiers ${JSON.stringify(tiers)}`, async () => {
      const db = configQuery([{ ...baseRow, category: 'volume_discount', tier_config: tiers, unit_amount: null }])
      await assert.rejects(loadPricingConfig(db.client as unknown as SupabaseClient, { strict: true }), /pricing is unavailable/)
      db.assertComplete()
    })
  }

  it('rejects invalid shipping increments', async () => {
    const db = configQuery([{ ...baseRow, category: 'shipping', key: 'ship_processed', metadata: { perPiece: -1 } }])
    await assert.rejects(loadPricingConfig(db.client as unknown as SupabaseClient, { strict: true }), /pricing is unavailable/)
    db.assertComplete()
  })

  it('does not treat inherited object properties as price keys', async () => {
    const db = configQuery([{ ...baseRow, key: '__proto__', unit_amount: 1 }])
    const config = await loadPricingConfig(db.client as unknown as SupabaseClient, { strict: true })
    assert.equal(config.printing.postcard_4x6, 45)
    assert.equal(Object.hasOwn(config.printing, '__proto__'), false)
    db.assertComplete()
  })
})
