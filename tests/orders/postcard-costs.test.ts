import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import { mailingSchema } from '@/lib/orders/mailing-options'
import { estimatePostcard } from '@/lib/orders/postcard-costs'

describe('P0.9 postcard costs', () => {
  it('uses the base non-gloss finish for each size and preserves explicit finish choices', () => {
    for (const mailPieceFormat of ['postcard_4x6', 'postcard_5x7', 'postcard_6x9', 'postcard_6x11'] as const) {
      const input = { serviceLevel: 'full_service', mailPieceFormat }
      assert.equal(mailingSchema.parse(input).finish, 'matte')
      assert.equal(mailingSchema.parse({ ...input, finish: 'gloss' }).finish, 'gloss')
      assert.equal(estimatePostcard(mailPieceFormat, 250, 'standard').finish, 'non-gloss')
    }
  })

  it('uses retail First Class below 250 for 4×6, even at the old 200-piece threshold', () => {
    for (const count of [1, 12, 199, 200, 249]) {
      const result = estimatePostcard('postcard_4x6', count, 'standard')
      assert.equal(result.mailClass, 'first_class')
      assert.deepEqual(result.unit, {
        retailCents: 125, printMills: 135, postageMills: 650, costMills: 785, contributionMills: 465,
      })
      assert.equal(result.grossMargin, 0.372)
      assert.equal(result.total.contributionMills, 465 * count)
    }
  })

  it('keeps fractional cents through the entire order and changes rates at each published tier', () => {
    const boundaries = [250, 500, 750, 1000, 2500, 5000, 10000]
    for (const [index, count] of boundaries.entries()) {
      const fc = estimatePostcard('postcard_4x6', count, 'first_class')
      const sc = estimatePostcard('postcard_4x6', count, 'standard')
      assert.equal(fc.unit.retailCents, [91, 88, 84, 76, 75, 72, 70][index])
      assert.equal(sc.unit.retailCents, fc.unit.retailCents + 1)
      assert.equal(fc.total.costMills, count * 595)
      assert.equal(sc.total.costMills, count * 602)
      assert.equal(estimatePostcard('postcard_4x6', count - 1, 'first_class').unit.retailCents,
        [125, 91, 88, 84, 76, 75, 72][index])
    }
  })

  it('flags conflicting postage notes without changing the P&L formulas', () => {
    for (const [size, print] of [['postcard_5x7', 145], ['postcard_6x9', 155], ['postcard_6x11', 170]] as const) {
      const small = estimatePostcard(size, 249, 'standard')
      assert.equal(small.mailClass, 'first_class')
      assert.equal(small.needsPostageReview, true)
      const fc = estimatePostcard(size, 250, 'first_class')
      assert.equal(fc.unit.costMills, print + 495)
      assert.equal(fc.needsPostageReview, size === 'postcard_6x11')
      const sc = estimatePostcard(size, 250, 'standard')
      assert.equal(sc.unit.costMills, print + 467)
      assert.equal(sc.needsPostageReview, false)
    }
  })

  it('rejects invalid inputs and unsafe totals', () => {
    for (const count of [0, -1, NaN, Infinity, 1.5, Number.MAX_SAFE_INTEGER]) {
      assert.throws(() => estimatePostcard('postcard_4x6', count, 'standard'), RangeError)
    }
    assert.throws(() => estimatePostcard('unknown' as never, 1, 'standard'), RangeError)
    assert.throws(() => estimatePostcard('postcard_4x6', 1, 'unknown' as never), RangeError)
  })
})
