import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import { assertDisplayedTotal, resolveCheckoutInput } from '../../../lib/orders/checkout-input'
import { CHECKOUT_JOB, CHECKOUT_LIST } from '../../helpers/checkout-snapshot-fixture'

const state = {
  mailingOptions: { serviceLevel: 'full_service', includePostage: true, postageType: 'first_class_forever' },
  addressValidation: { orderId: CHECKOUT_JOB, deliverableRecords: -1 },
  listData: { selectedListId: CHECKOUT_LIST, totalRecords: 0.5 },
}

describe('checkout input', () => {
  it('ignores client counts and supplies the existing option defaults', () => {
    const input = resolveCheckoutInput(state)
    assert.deepEqual(input.selection, { selectedListId: CHECKOUT_LIST })
    assert.equal(input.mailingOptions.mailPieceFormat, 'postcard_4x6')
    assert.equal(input.validationJobId, CHECKOUT_JOB)
  })

  it('uses consolidated selections and options when old fields conflict', () => {
    const input = resolveCheckoutInput({ ...state,
      campaignSettings: { mailingOptions: { serviceLevel: 'ship_processed' } },
      dataAndMapping: { listData: { manualRecords: [{ first_name: 'Example' }] } },
    })
    assert.equal(input.mailingOptions.serviceLevel, 'ship_processed')
    assert.equal(input.selection.selectedListId, undefined)
    assert.equal(input.selection.manualRecords?.length, 1)
  })

  for (const options of [
    {}, { serviceLevel: 'free' }, { serviceLevel: 'full_service', finish: 'unknown' },
    { serviceLevel: 'full_service', includePostage: true }, { serviceLevel: 'full_service' },
    { serviceLevel: 'ship_processed', mailPieceFormat: '__proto__' },
  ]) {
    it(`rejects invalid options ${JSON.stringify(options)}`, () => {
      assert.throws(() => resolveCheckoutInput({ ...state, mailingOptions: options }), /Invalid mailing/)
    })
  }

  it('requires a real validation job rather than a browser count', () => {
    assert.throws(() => resolveCheckoutInput({ ...state, addressValidation: { deliverableRecords: 100 } }), /Validate/)
  })

  it('rejects an unpriced design or a design that differs from the selected piece', () => {
    for (const formatId of ['postcard_6x9', 'postcard_6x11', 'letter_8_5x11', 'unknown']) {
      assert.throws(() => resolveCheckoutInput({ ...state, design: { designJson: { formatId } } }), /design format/)
    }
    assert.doesNotThrow(() => resolveCheckoutInput({ ...state, design: { designJson: { formatId: 'postcard_4x6' } } }))
  })

  it('rejects malformed list selectors', () => {
    assert.throws(() => resolveCheckoutInput({ ...state, listData: { selectedListId: 'someone-else' } }), /Invalid/)
  })

  it('checks a displayed amount without using it as a pricing authority', () => {
    assert.doesNotThrow(() => assertDisplayedTotal(undefined, 118))
    assert.doesNotThrow(() => assertDisplayedTotal(1.18, 118))
    for (const amount of [0, -1, 0.01, 1.179, 1.19, NaN, Infinity, '1.18', null]) {
      assert.throws(() => assertDisplayedTotal(amount, 118), /price changed/)
    }
  })
})
