import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import * as snapshotModule from '../../lib/orders/checkout-snapshot'
import { CHECKOUT_USER, checkoutQuoteFixture } from '../helpers/checkout-snapshot-fixture'
import { loadIsolatedRoute } from '../helpers/isolated-route'

type RecipientModule = typeof import('../../lib/fulfillment/dispatch-recipients')
const { loadRecipients } = loadIsolatedRoute<RecipientModule>('lib/fulfillment/dispatch-recipients.ts', {
  'server-only': {},
  '@/utils/supabase/service': {},
  '@/lib/orders/checkout-snapshot': snapshotModule,
})

describe('checkout fulfillment recipients', () => {
  const db = { from: () => assert.fail('New checkout must never reload a mutable list') }

  function order() {
    const { snapshot } = checkoutQuoteFixture()
    return {
      created_by: CHECKOUT_USER, checkout_version: 1, record_count: snapshot.recordCount,
      total_cost: snapshot.amountCents / 100,
      metadata: { checkout: snapshot, order_state: {
        listData: { selectedListId: 'changed-list', manualRecords: [{ first_name: 'Wrong' }] },
      } },
    }
  }

  it('uses exactly the paid deliverable snapshot even if a source list changes', async () => {
    const row = order()
    const result = await loadRecipients(db as unknown as Parameters<typeof loadRecipients>[0], row)
    assert.deepEqual(result, row.metadata.checkout.recipients)
    assert.equal(result.length, row.record_count)
  })

  it('rejects missing snapshots instead of silently reading old wizard fields', async () => {
    const row = { ...order(), metadata: { order_state: { listData: { manualRecords: [] } } } }
    await assert.rejects(loadRecipients(db as unknown as Parameters<typeof loadRecipients>[0], row), /snapshot/)
  })

  it('rejects a changed stored total, recipient, or count', async () => {
    const changedRecipient = order()
    changedRecipient.metadata.checkout.recipients.push(changedRecipient.metadata.checkout.recipients[0])
    for (const row of [{ ...order(), total_cost: 0.01 }, { ...order(), record_count: 1 }, changedRecipient]) {
      await assert.rejects(loadRecipients(db as unknown as Parameters<typeof loadRecipients>[0], row), /snapshot/)
    }
  })

  it('does not trust a snapshot embedded in an old browser-controlled order', async () => {
    const row = { ...order(), checkout_version: null, metadata: {
      checkout: checkoutQuoteFixture().snapshot,
      order_state: { listData: { manualRecords: [{ first_name: 'Legacy' }] } },
    } }
    const result = await loadRecipients(db as unknown as Parameters<typeof loadRecipients>[0], row)
    assert.deepEqual(result, [{ first_name: 'Legacy' }])
  })
})
