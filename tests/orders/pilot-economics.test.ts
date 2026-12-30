import { strict as assert } from 'node:assert'
import { comparePilotValidation, reviewValidationProposal } from '@/lib/orders/pilot-economics'

describe('Historical B4 fee and credit proposal for comparison only', () => {
  it('uses submitted count for the fee and qualifying mailed count for the capped credit', () => {
    for (const [submitted, mailed, fee, credit] of [
      [2, 0, 300, 0], [10, 1, 300, 5], [10, 10, 300, 50], [100, 59, 300, 295],
      [100, 60, 300, 300], [100, 100, 300, 300], [199, 199, 300, 300],
      [200, 0, 800, 0], [200, 159, 800, 795], [200, 160, 800, 800],
      [249, 249, 800, 800], [250, 250, 800, 800], [1000, 1000, 800, 800],
    ]) {
      assert.deepEqual(reviewValidationProposal(submitted, mailed),
        { feeCents: fee, creditCents: credit, retainedCents: fee - credit })
    }
  })

  it('never extrapolates to singles, invalid credits or unapproved tiers', () => {
    for (const [submitted, mailed] of [[1, 1], [1001, 10], [10, 11], [10, -1], [10.1, 1], [10, NaN]]) {
      assert.throws(() => reviewValidationProposal(submitted, mailed), RangeError)
    }
  })
})

describe('Historical B4 comparison with included validation', () => {
  const completed = { submitted: 10, mailed: 10, validation: 'completed' as const, providerCostCents: 100 }

  it('subtracts validation once and preserves fractional cents at the smallest quantities', () => {
    const ten = comparePilotValidation(completed)
    assert.deepEqual(ten.included, { customerTotalCents: 1250, contributionMills: 3650 })
    assert.deepEqual(ten.proposed, { customerTotalCents: 1500, contributionMills: 6150 })
    const one = comparePilotValidation({ ...completed, submitted: 2, mailed: 1 })
    assert.deepEqual(one.included, { customerTotalCents: 125, contributionMills: -535 })
    assert.deepEqual(one.proposed, { customerTotalCents: 420, contributionMills: 2415 })
    const reuse = comparePilotValidation({ ...completed, submitted: 1, mailed: 1, validation: 'reused', providerCostCents: 0 })
    assert.deepEqual(reuse.included, { customerTotalCents: 125, contributionMills: 465 })
    assert.deepEqual(reuse.proposed, reuse.included)
  })

  it('separates submitted, billed and mailed quantities at the tier boundaries', () => {
    const example = { ...completed, submitted: 199, mailed: 60 }
    const first = comparePilotValidation(example)
    const header = comparePilotValidation({ ...example, providerCostCents: 400 })
    const next = comparePilotValidation({ ...example, submitted: 200, providerCostCents: 400 })
    assert.equal(first.proposed.customerTotalCents, 7500)
    assert.equal(header.proposed.customerTotalCents, 7500)
    assert.equal(first.included.contributionMills - header.included.contributionMills, 3000)
    assert.equal(next.proposed.customerTotalCents, 8000)
    assert.equal(next.included.customerTotalCents, 7500)
    for (const [mailed, total, contribution] of [
      [249, 31125, 111785], [250, 22750, 74750], [500, 44000, 138500],
      [750, 63000, 179750], [1000, 76000, 161000],
    ]) {
      const result = comparePilotValidation({ ...completed, submitted: 1000, mailed, providerCostCents: 400 })
      assert.deepEqual(result.included, { customerTotalCents: total, contributionMills: contribution })
      assert.deepEqual(result.proposed, result.included)
    }
  })

  it('keeps a completed but unused check distinct from failure or cancellation before results', () => {
    const unused = { ...completed, submitted: 200, mailed: 0, providerCostCents: 400 }
    assert.deepEqual(comparePilotValidation(unused).proposed, { customerTotalCents: 800, contributionMills: 4000 })
    const failed = comparePilotValidation({ ...unused, validation: 'failed' })
    assert.deepEqual(failed.proposed, { customerTotalCents: 0, contributionMills: -4000 })
    assert.deepEqual(failed.included, comparePilotValidation(unused).included)
    assert.equal(comparePilotValidation({ ...unused, validationRefundCents: 800 }).proposed.customerTotalCents, 0)
  })

  it('uses cumulative refunds, keeps print costs and never returns more than the fee', () => {
    const adjusted = { ...completed, validationRefundCents: 100, mailingRefundCents: 200 }
    const result = comparePilotValidation(adjusted)
    assert.deepEqual(result.proposed, { customerTotalCents: 1200, contributionMills: 3150 })
    assert.deepEqual(result.included, { customerTotalCents: 1050, contributionMills: 1650 })
    assert.deepEqual(comparePilotValidation(adjusted), result)
    assert.equal(comparePilotValidation({ ...completed, validationRefundCents: 250 }).proposed.customerTotalCents, 1250)
    for (const invalid of [
      { validationRefundCents: 251 }, { mailingRefundCents: 1251 }, { validationRefundCents: -1 },
      { providerCostCents: 1.5 }, { providerCostCents: NaN }, { validation: 'reused' as const },
      { providerCostCents: 900719925474099, mailingRefundCents: 1250 },
      { validation: 'failed' as const }, { submitted: 1, mailed: 1 }, { submitted: 1001 },
      { submitted: 9 }, { mailed: -1 }, { mailed: 0.5 },
    ]) assert.throws(() => comparePilotValidation({ ...completed, ...invalid }), RangeError)
  })
})
