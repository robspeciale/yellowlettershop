import { strict as assert } from 'node:assert'
import { calculatePricing, DEFAULT_PRICING, eligiblePostage, UnavailableFormatError } from '@/lib/orders/pricing'
import { matchesProduct } from '@/lib/orders/production-check'
import { candidate } from './postcard-sample'

describe('Postage eligibility by finished size and verified count', () => {
  for (const format of ['postcard_4x6', 'postcard_5x7', 'postcard_6x9', 'postcard_6x11',
    'letter_8_5x11', 'letter_folded'] as const) {
    it('honors the correct minimum without substituting postage for ' + format, () => {
      const minimum = format.startsWith('postcard_') ? 250 : 200
      const rates = { ...DEFAULT_PRICING, printing: { [format]: 60 } }
      for (const count of [1, 199, 200, 249, 250, 251]) {
        for (const postageType of ['first_class_discounted', 'standard', 'first_class_forever'] as const) {
          const valid = postageType === 'first_class_forever' || count >= minimum
          const options = { serviceLevel: 'full_service', mailPieceFormat: format, postageType,
            finish: 'matte', paperStock: 'standard_14pt', includePostage: true } as const
          const price = () => calculatePricing(options, count, rates)
          if (valid) assert.equal(price().postage, count * DEFAULT_PRICING.postage[postageType]! / 100)
          else assert.throws(price, UnavailableFormatError)
          if (format === 'postcard_4x6') {
            assert.equal(matchesProduct({ ...candidate('test'), postage: postageType, maximum: 1000 }, options, count), valid)
          }
        }
      }
    })
  }
  it('fails closed on missing size, unspecified postage or invalid piece counts', () => {
    assert.equal(eligiblePostage('standard', 250, undefined), false)
    assert.equal(eligiblePostage(undefined, 250, 'postcard_4x6'), false)
    for (const count of [0, -1, NaN, Infinity, 250.5]) {
      assert.equal(eligiblePostage('first_class_forever', count, 'postcard_4x6'), false)
      assert.equal(eligiblePostage('standard', count, 'postcard_4x6'), false)
    }
  })
})
