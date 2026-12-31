import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import { checkoutProofState, readCheckoutSnapshot, type CheckoutSnapshotOrder } from '../../../lib/orders/checkout-snapshot'
import { CHECKOUT_USER, checkoutQuoteFixture } from '../../helpers/checkout-snapshot-fixture'

function order(): CheckoutSnapshotOrder {
  const { snapshot } = checkoutQuoteFixture()
  return {
    checkout_version: 1, created_by: CHECKOUT_USER, record_count: snapshot.recordCount,
    total_cost: snapshot.amountCents / 100,
    metadata: { checkout: snapshot, order_state: { listData: { manualRecords: [{ first_name: 'Wrong' }] } } },
  }
}

describe('protected checkout snapshot', () => {
  it('ignores historic browser snapshots without the protected version column', () => {
    const legacy = { ...order(), checkout_version: null }
    assert.equal(readCheckoutSnapshot(legacy), null)
    assert.deepEqual(checkoutProofState(legacy), legacy.metadata?.order_state)
  })

  for (const [name, patch] of [
    ['owner', { created_by: '44444444-4444-4444-8444-444444444444' }],
    ['count', { record_count: 1 }],
    ['total', { total_cost: 2.35 }],
    ['version', { checkout_version: 2 }],
    ['missing snapshot', { metadata: {} }],
  ] as const) {
    it(`rejects a changed ${name}`, () => {
      assert.throws(() => readCheckoutSnapshot({ ...order(), ...patch }), /snapshot/)
    })
  }

  it('rejects recipient changes without falling back to mutable list metadata', () => {
    const row = order()
    const { snapshot } = checkoutQuoteFixture()
    snapshot.recipients[0].address_line_1 = '200 Changed Ave'
    row.metadata = { checkout: snapshot }
    assert.throws(() => readCheckoutSnapshot(row), /snapshot/)
  })

  it('is independent of JSON object key order after a database round trip', () => {
    const { snapshot } = checkoutQuoteFixture()
    const reorder = (value: unknown): unknown => Array.isArray(value)
      ? value.map(reorder)
      : value && typeof value === 'object'
        ? Object.fromEntries(Object.entries(value).reverse().map(([key, child]) => [key, reorder(child)]))
        : value
    assert.deepEqual(readCheckoutSnapshot({ ...order(), metadata: { checkout: reorder(snapshot) } }), snapshot)
  })
})
