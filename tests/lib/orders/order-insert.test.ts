import { describe, it } from 'mocha'
import { strict as assert } from 'assert'
import { buildOrderInsert } from '../../../lib/orders/order-insert'
import { checkoutProofState, readCheckoutSnapshot } from '../../../lib/orders/checkout-snapshot'
import { CHECKOUT_USER, checkoutQuoteFixture } from '../../helpers/checkout-snapshot-fixture'

const state = {
  pricing: { totalPrice: 0.01 },
  accuzipValidation: { deliverableRecords: 1 },
  addressValidation: { deliverableRecords: 0 },
  mailingOptions: { serviceLevel: 'print_only' },
  listData: { manualRecords: [{ first_name: 'Untrusted' }], totalRecords: 1 },
  dataAndMapping: { listData: { selectedListId: 'untrusted' } },
  payment: { paymentIntentId: 'untrusted', amount: 0.01 },
}

describe('buildOrderInsert', () => {
  it('uses only the trusted quote for totals, quantity, payment, and recipient metadata', () => {
    const quote = checkoutQuoteFixture()
    const ins = buildOrderInsert(
      state,
      CHECKOUT_USER,
      { paymentIntentId: 'pi_123', amountAuthorized: 2.36 },
      '2026-08-30T00:00:00Z',
      quote,
    )
    assert.equal(ins.checkout_version, 1)
    assert.equal(ins.created_by, CHECKOUT_USER)
    assert.equal(ins.status, 'submitted')
    assert.equal(ins.record_count, 2)
    assert.equal(ins.total_cost, 2.36)
    assert.equal(ins.cost_per_piece, 1.18)
    assert.equal(ins.mail_class, 'full_service')
    assert.equal(ins.postage_type, 'first_class_forever')
    assert.equal(ins.stripe_payment_intent_id, 'pi_123')
    assert.equal(ins.amount_authorized, 2.36)
    assert.equal(ins.payment_status, 'authorized')
    assert.deepEqual(ins.metadata.checkout, quote.snapshot)
    const saved = ins.metadata.order_state as Record<string, unknown>
    assert.deepEqual(saved.pricing, quote.pricing)
    assert.deepEqual(saved.payment, { paymentIntentId: 'pi_123', amount: 2.36, status: 'authorized' })
    assert.deepEqual(saved.addressValidation, saved.accuzipValidation)
    assert.deepEqual(saved.mailingOptions, quote.snapshot.mailingOptions)
    assert.equal(JSON.stringify(saved).includes('Untrusted'), false)
    assert.deepEqual(readCheckoutSnapshot(ins), quote.snapshot)
    const proof = checkoutProofState(ins)
    assert.deepEqual(proof.listData, { manualRecords: [quote.snapshot.recipients[0]], totalRecords: 2 })
  })

  it('rejects a quote for another owner or an amount different from verified Stripe', () => {
    const quote = checkoutQuoteFixture()
    assert.throws(() => buildOrderInsert(state, 'other-user',
      { paymentIntentId: 'pi_123', amountAuthorized: 2.36 }, 't', quote), /does not match/)
    assert.throws(() => buildOrderInsert(state, CHECKOUT_USER,
      { paymentIntentId: 'pi_123', amountAuthorized: 2.35 }, 't', quote), /does not match/)
  })
})
