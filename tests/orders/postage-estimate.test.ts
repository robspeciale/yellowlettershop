import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import { estimatePostage, type PostageOptions } from '@/lib/orders/postage-estimate'

const full = { format: 'postcard_4x6', mailClass: 'first_class', eligibility: 'full_rate' } as const
const presort = { ...full, eligibility: 'presort' } as const
const standard = { ...full, mailClass: 'standard', eligibility: 'standard' } as const

function estimated(quantity: number, options: PostageOptions) {
  const result = estimatePostage(quantity, options)
  assert.equal(result.status, 'estimate')
  assert.equal(result.label, 'Private estimate pending Redstone confirmation')
  assert.equal(result.sourceDate, '2026-12-21')
  assert.equal(result.mailClass, options.mailClass)
  assert.equal(result.eligibility, options.eligibility)
  assert.equal(result.otherFeesCents, null)
  assert(!JSON.stringify(result).includes('retail'))
  return result
}

function held(quantity: number, options: PostageOptions, reason: string) {
  assert.deepEqual(estimatePostage(quantity, options), { status: 'held', reason })
}

describe('P0.0b private postage estimates for one fictional final mailing', () => {
  it('withholds simulation rates in production even when a caller requests an explicit service', () => {
    const previous = process.env.NODE_ENV
    try {
      Reflect.set(process.env, 'NODE_ENV', 'production')
      for (const options of [full, presort, standard]) held(500, options, 'simulation-only')
    } finally {
      if (previous === undefined) Reflect.deleteProperty(process.env, 'NODE_ENV')
      else Reflect.set(process.env, 'NODE_ENV', previous)
    }
  })

  it('keeps the print floor separate from First Class and presort eligibility', () => {
    for (const [quantity, subtotal, adjustment, postage, combined] of [
      [1, 14, 4986, 65, 5065],
      [199, 2687, 2313, 12935, 17935],
      [200, 2700, 2300, 13000, 18000],
      [249, 3362, 1638, 16185, 21185],
      [250, 3375, 0, 16250, 19625],
      [499, 6737, 0, 32435, 39172],
      [500, 6750, 0, 32500, 39250],
    ]) {
      const plan = estimated(quantity, full)
      assert(plan.print)
      assert.equal(plan.print.subtotalCents, subtotal)
      assert.equal(plan.print.minimumAdjustmentCents, adjustment)
      assert.equal(plan.print.totalCents, subtotal + adjustment)
      assert.equal(plan.print.stock, '100# dull')
      assert.equal(plan.postage.minCents, postage)
      assert.equal(plan.postage.maxCents, postage)
      assert.equal(plan.combinedCents, combined)
    }
    held(499, presort, 'presort-below-500')
    const qualified = estimated(500, presort)
    assert.equal(qualified.print?.totalCents, 6750)
    assert.equal(qualified.postage.minCents, 22650)
    assert.equal(qualified.postage.maxCents, 24750)
    assert.equal(qualified.combinedCents, 31500)
    const uncertain = estimated(500, { ...full, eligibility: 'unknown' })
    assert.equal(uncertain.combinedCents, 39250)
    assert.deepEqual(uncertain.review, ['confirm-first-class-eligibility'])
  })

  it('does not substitute First Class when Standard is unavailable or unverified', () => {
    held(199, standard, 'standard-below-200')
    for (const eligibility of ['unknown', 'presort', 'full_rate', 'letter_cap'] as const) {
      held(500, { ...standard, eligibility }, 'confirm-standard-eligibility')
    }
    held(500, { ...full, eligibility: 'standard' }, 'check-first-class-options')
    for (const [quantity, min, max, print, combined] of [
      [200, 7916, 9340, 5000, 14340],
      [249, 9855, 11628, 5000, 16628],
      [250, 9895, 11675, 3375, 15050],
      [499, 19750, 23303, 6737, 30040],
      [500, 19790, 23350, 6750, 30100],
    ]) {
      const plan = estimated(quantity, standard)
      assert.equal(plan.postage.minCents, min)
      assert.equal(plan.postage.maxCents, max)
      assert.equal(plan.print?.totalCents, print)
      assert.equal(plan.combinedCents, combined)
    }
  })

  it('keeps four decimal places until order rounding and reconciles the displayed cents', () => {
    const plan = estimated(251, standard)
    assert.deepEqual(plan.postage, {
      minUnitTenThousandths: 3958, maxUnitTenThousandths: 4670,
      minTenThousandths: 993458, maxTenThousandths: 1172170, minCents: 9935, maxCents: 11722,
    })
    assert.equal(plan.print?.subtotalTenThousandths, 338850)
    assert.equal(plan.print?.totalCents, 3389)
    assert.equal(plan.roundingAdjustmentCents, -1)
    assert.equal(plan.combinedCents, 15110)
    const floor = estimated(249, standard)
    assert.equal(floor.print?.subtotalTenThousandths, 336150)
    assert.equal(floor.print?.minimumAdjustmentTenThousandths, 163850)
    assert.equal(floor.print?.totalCents, 5000)
    assert.equal(estimated(501, presort).combinedCents, 31563)
  })

  it('maps invoice aliases to one 4 × 6 product without changing the original label or charging twice', () => {
    const expected = estimated(500, presort)
    for (const format of ['4 × 6', '4x6', '4.25 x 6', '4.25×6', 'postcard_4.25x6']) {
      assert.deepEqual(estimated(500, { ...presort, format }), { ...expected, originalFormat: format })
    }
    for (const format of ['4.25 × 6.25', 'postcard_6x4', '6 × 10', 'postcard_unknown', 'constructor']) {
      held(500, { ...full, format }, 'unsupported-format')
    }
  })

  it('preserves size, stock and print instructions with no historical gloss fee or color surcharge', () => {
    for (const [format, unit] of [
      ['postcard_4x6', 1350], ['postcard_5x7', 1450], ['postcard_6x9', 1550], ['postcard_6x11', 1700],
    ] as const) {
      for (const stock of ['100# dull', '100# gloss'] as const) {
        for (const printMode of ['4/4', '4/1', '1/1'] as const) {
          const options = { ...full, format, stock, printMode }
          const { print } = estimated(250, options)
          assert(print)
          assert.equal(print.stock, stock)
          assert.equal(print.printMode, printMode)
          assert.equal(print.unitTenThousandths, unit)
          assert.equal(print.totalCents, unit * 2.5)
          assert.equal(estimated(249, options).print?.totalCents, 5000)
        }
      }
    }
  })

  it('never infers an oversized threshold or applies small-card discounts to 6 × 11', () => {
    const format = 'postcard_6x11'
    for (const quantity of [199, 200, 249, 250, 499, 500]) {
      held(quantity, { ...standard, format }, 'confirm-6x11-standard')
      held(quantity, { ...presort, format }, 'confirm-6x11-presort')
      assert.equal(estimated(quantity, { ...full, format }).postage.maxCents, 82 * quantity)
      assert.equal(estimated(quantity, { ...full, format: '6 × 9' }).postage.maxCents, 65 * quantity)
    }
    assert.equal(estimated(500, { ...presort, format: '6 × 9' }).postage.maxCents, 24750)
    const confirmed = estimated(500, { ...full, format, eligibility: 'letter_like_presort' })
    assert.equal(confirmed.postage.minCents, 31050)
    assert.equal(confirmed.postage.maxCents, 35350)
    assert.equal(confirmed.combinedCents, 43850)
    assert.deepEqual(confirmed.review, ['confirm-6x11-thresholds'])
  })

  it('uses the owner’s letter caps and leaves unknown print amounts and unquoted lower bounds empty', () => {
    for (const format of ['letter_folded', 'letter_8_5x11']) {
      for (const mailClass of ['standard', 'first_class'] as const) {
        const plan = estimated(500, { format, mailClass, eligibility: 'letter_cap' })
        assert.match(plan.source, /Rob/)
        assert.equal(plan.postage.minCents, null)
        assert.equal(plan.postage.maxCents, mailClass === 'standard' ? 23500 : 41000)
        assert.equal(plan.print, null)
        assert.equal(plan.combinedCents, null)
        assert(plan.review.includes('print-cost-unknown'))
      }
      held(500, { ...presort, format }, 'check-letter-options')
    }
    const smallest = estimated(200, { ...standard, format: '3.5 × 5' })
    assert.equal(smallest.postage.maxCents, 9340)
    assert.equal(smallest.combinedCents, null)
    assert.equal(smallest.print, null)
  })

  it('blocks an empty mailing, unsafe arithmetic, missing evidence and unsupported options', () => {
    for (const quantity of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER]) {
      held(quantity, full, 'invalid-quantity')
    }
    for (const invalid of [null, {}, { ...standard, eligibility: undefined }, { ...full, mailClass: 'priority' },
      { ...full, printMode: '2/2' }, { ...full, stock: '14pt' }, { ...full, retailCents: 120 }]) {
      held(500, invalid as PostageOptions, 'invalid-options')
    }
  })
})
