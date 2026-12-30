import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import { demoBatchOrder } from '@/lib/orders/batch-planner'
import type { BatchSelection } from '@/lib/orders/batch-policy'
import { costRun, qualification, type SmartCosts } from '@/lib/orders/smart-cost'
import { smartOrder, type SmartOrder } from '@/lib/orders/smart-ready'

const now = '2027-01-22T15:00:00Z'
const earlier = '2027-01-22T14:00:00Z'
const costs: SmartCosts = { setupCents: 900, extraTemplateCents: 250, qualifications: [] }

function card(id: string, quantity: number, changes: Partial<BatchSelection> = {}) {
  return smartOrder(demoBatchOrder('SIM-' + id, {
    quantity, format: '4x6', method: 'indicia', stock: '100# dull', finishing: '4/4',
    mailClass: 'standard', tracking: 'none', service: quantity < 250 ? 'economy' : null, ...changes,
  }), earlier)
}

function evidence(orders: SmartOrder[]) {
  return { ...costs, qualifications: [qualification(orders, now)] }
}

describe('Smart Batch Planner private run estimates', () => {
  it('rounds once per run and counts each accepted fee, setup, extra template and order cost once', () => {
    const orders = [card('A', 100), card('B', 100, { service: 'guaranteed' }), card('C', 51)]
    orders[0].otherCents = 31
    const amounts = evidence(orders)
    const result = costRun(orders, amounts, now)
    assert.deepEqual(result.issues, [])
    assert.equal(result.revenueCents, 251 * 125 + 5000)
    assert.deepEqual([result.setupCents, result.templateCents, result.validationCents,
      result.processingCents, result.otherCents], [900, 500, 900, 600, 31])
    assert.deepEqual([result.printCents, result.postageCents, result.roundingAdjustmentCents,
      result.adjustmentCents, result.combinedCents], [3389, 11722, -1, 0, 15110])
    assert.equal(result.contributionCents, 18334)
    assert.deepEqual(costRun([...orders].reverse(), amounts, now), result)
  })

  it('separates the Standard target and supplier print floor using counts after exclusions', () => {
    for (const [count, print, floor, combined] of [
      [199, 5000, 2313, null], [200, 5000, 2300, 14340], [220, 5000, 2030, 15274],
      [249, 5000, 1638, 16628], [250, 3375, 0, 15050],
    ] as const) {
      const orders = [card('A', 80), card('B', count - 80)]
      orders[1].submitted = 175
      orders[1].validated = 170
      const run = costRun(orders, evidence(orders), now)
      assert.deepEqual([run.printCents, run.adjustmentCents, run.combinedCents], [print, floor, combined])
      assert.equal(run.qualified, count >= 200)
      assert.equal(run.issues.length, count >= 200 ? 0 : 1)
      assert.equal(run.contributionCents, combined === null ? null : 125 * count - combined - 2150)
      const missing = costRun(orders, costs, now)
      assert.equal(missing.printCents, print)
      assert.deepEqual([missing.postageCents, missing.combinedCents, missing.contributionCents,
        missing.scenario], [null, null, null, null])
      assert.match(missing.issues.join(' '), /Standard/)
    }
  })

  it('budgets full First Class postage until the actual run independently qualifies', () => {
    const first = { mailClass: 'first_class', stock: '100# gloss' } as const
    for (const [count, full, verified] of [
      [200, 18000, 18000], [249, 21185, 21185], [250, 19625, 19625],
      [499, 39172, 39172], [500, 39250, 31500],
    ]) {
      const orders = [card('A', 1, first), card('B', count - 1, first)]
      orders[1].submitted = 510
      const fallback = costRun(orders, costs, now)
      assert.equal(fallback.combinedCents, full)
      assert.deepEqual(fallback.issues, [])
      assert.equal(fallback.qualified, false)
      assert.equal(fallback.scenario, 'full-or-nonpresort')
      const confirmed = costRun(orders, evidence(orders), now)
      assert.equal(confirmed.combinedCents, verified)
      assert.equal(confirmed.qualified, count >= 500)
    }
    const forever = [card('C', 500, { ...first, method: 'forever' })]
    assert.equal(costRun(forever, evidence(forever), now).combinedCents, 39250)
  })

  it('binds the fictional decision to every member, revision, validation, selection and exact time', () => {
    const orders = [card('A', 250), card('B', 250)]
    const fixture = evidence(orders)
    const original = costRun(orders, fixture, now)
    assert.equal(original.qualified, true)
    assert.equal(costRun(orders, fixture, '2027-01-22T15:00:01Z').contributionCents, null)
    assert.equal(costRun([orders[0]], fixture, now).qualified, false)
    assert.equal(costRun(orders, evidence([orders[1]]), now).qualified, false)
    assert.equal(costRun(orders, { ...costs, qualifications: ['qualified'] }, now).qualified, false)
    assert.deepEqual(costRun(orders, { ...costs, qualifications: fixture.qualifications.concat(fixture.qualifications) },
      now), original)
    const changes: ((item: SmartOrder) => void)[] = [
      item => { item.order.id = 'SIM-NEW' },
      item => { item.order.customer = 'SIM-OTHER' },
      item => { item.order.tenant = 'SIM-OTHER' },
      item => { item.order.revision = item.order.approvedRevision = 2 },
      item => { item.submitted = 252 },
      item => { item.validatedAt = now },
      item => { item.validationRevision = 2 },
      item => { item.validated = 249 },
      item => { item.order.selection.quantity = item.final = 249 },
      item => { item.order.selection.stock = '100# gloss' },
      item => { item.order.selection.tracking = 'shared' },
      item => { item.order.selection.mailClass = 'first_class' },
      item => { item.order.printMode = '4/1' },
    ]
    for (const change of changes) {
      const revised = [card('A', 250), card('B', 250)]
      change(revised[0])
      assert.notEqual(qualification(revised, now), fixture.qualifications[0])
      assert.equal(costRun(revised, fixture, now).qualified, false)
    }
  })

  it('retains explicit zeros and losses while withholding incomplete or unsafe amounts', () => {
    const only = card('A', 1, { mailClass: 'first_class' })
    const alone = costRun([only], { ...costs, setupCents: 0, extraTemplateCents: null }, now)
    assert.deepEqual([alone.setupCents, alone.templateCents, alone.contributionCents], [0, 0, -5440])
    const orders = [card('B', 125), card('C', 125)]
    const fixture = evidence(orders)
    for (const amount of [null, -1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER]) {
      for (const key of ['setupCents', 'extraTemplateCents'] as const) {
        const run = costRun(orders, { ...fixture, [key]: amount }, now)
        assert.equal(run.contributionCents, null)
        assert(run.issues.length > 0)
      }
      for (const key of ['validationCents', 'processingCents', 'otherCents'] as const) {
        const run = costRun([orders[0], { ...orders[1], [key]: amount }], fixture, now)
        assert.equal(run[key], null)
        assert.equal(run.contributionCents, null)
        assert.equal(run.combinedCents, 15050)
        assert(run.issues.length > 0)
      }
    }
  })

  it('withholds revenue for invalid groups, duplicate receipts, pending orders and unavailable stock rates', () => {
    const a = card('A', 250)
    const b = card('B', 250)
    const invalid: SmartOrder[][] = [
      [], [a, a], [a, { ...b, receipt: a.receipt }], [a, { ...b, capturedCents: 2 }],
      [a, { ...b, payment: 'authorized' }], [a, { ...b, reserved: true }], [{ ...a, cancelled: true }],
      [a, { ...b, final: null }], [a, { ...b, validated: null }], [a, { ...b, submitted: 249 }],
      [a, card('B', 250, { tracking: 'isolated' })], [a, card('B', 250, { stock: '100# gloss' })],
      [card('A', 250, { format: '5x7' })], [card('A', 250, { stock: '14pt' })],
      [card('A', 1_000_000), b],
    ]
    for (const group of invalid) {
      const result = costRun(group, evidence(group), now)
      assert.deepEqual([result.revenueCents, result.combinedCents, result.contributionCents], [null, null, null])
      assert(result.issues.length > 0)
    }
  })
})
