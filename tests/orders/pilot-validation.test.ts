import { strict as assert } from 'node:assert'
import { ZodError } from 'zod'
import {
  estimateValidationCents, pilotValidationPolicy, simulatePilotValidation, type PilotValidationEvent,
} from '@/lib/orders/pilot-validation'

type Check = Extract<PilotValidationEvent, { type:'check' }>
function check(id:string, submitted = 10, changes:Partial<Check> = {}):Check {
  return {
    type:'check', id, draftId:'draft-' + id, revision:1, submitted, mailed:submitted,
    genuine:true, eligibleReuse:false, costCents:estimateValidationCents(submitted),
    outcome:'completed', ...changes,
  }
}
const resolve = (id:string, checkId:string, costCents:number) => ({ type:'resolve' as const, id, checkId, costCents })
const run = (...events:PilotValidationEvent[]) => simulatePilotValidation(events)

describe('local 4 x 6 included validation policy', () => {
  it('has no spending, provider, free month, standalone sale, separate credit or customer pilot authority', () => {
    assert.ok(Object.isFrozen(pilotValidationPolicy))
    assert.deepEqual(pilotValidationPolicy, {
      included:true, pilotOpen:false, standalone:false, separateCredits:false, paidValidation:false,
      freeMonthStarted:false, feeCents:0, creditCents:0,
      maxBatches:5, budgetCents:2000, minFresh:2, maxFresh:1000, headerRows:1, maxPerDraft:1,
    })
    assert.deepEqual(run(), { batches:0, spentCents:0, remainingCents:2000, unresolved:false, results:[] })
  })

  it('adds one header to genuine rows for the estimate and never extrapolates a price', () => {
    for (const [rows, cost] of [[2, 100], [198, 100], [199, 400], [200, 400], [999, 400], [1000, 600]]) {
      assert.equal(estimateValidationCents(rows), cost)
      const summary = run(check('boundary', rows))
      assert.equal(summary.batches, 1)
      assert.equal(summary.spentCents, cost)
      assert.equal(summary.results[0].costCents, cost)
    }
    for (const rows of [NaN, Infinity, 1.5, -1, 0, 1, 1001]) assert.equal(estimateValidationCents(rows), null)
  })

  it('reuses verified results before pricing, including one recipient, without consuming the fresh allowance', () => {
    const reuse = check('old', 1, { eligibleReuse:true })
    const batch = check('new', 2, { draftId:reuse.draftId, revision:2 })
    const summary = run(reuse, check('old-batch', 1000, { eligibleReuse:true }), batch)
    assert.deepEqual(summary.results.map(item => item.status), ['reused', 'reused', 'fresh'])
    assert.deepEqual(summary.results.map(item => item.costCents), [0, 0, 100])
    assert.equal(summary.results[0].contributionMills, 465)
    assert.equal(summary.batches, 1)
    assert.equal(summary.spentCents, 100)
  })

  it('blocks standalone, single, padded, over-limit and contradictory requests without spending', () => {
    const summary = run(
      check('standalone', 100, { standalone:true }), check('standalone-reuse', 1, { standalone:true, eligibleReuse:true }),
      check('empty', 0), check('single', 1, { costCents:100 }), check('too-many', 1001, { costCents:600 }),
      check('padded', 2, { genuine:false }), check('extra', 10, { mailed:11 }), check('negative', 10, { mailed:-1 }),
      check('failed', 10, { outcome:'failed' }), check('misused', 10, { eligibleReuse:true, outcome:'uncertain', mailed:0 }),
    )
    assert.ok(summary.results.every(item => item.status === 'blocked' && item.manualReview))
    assert.equal(summary.batches, 0)
    assert.equal(summary.spentCents, 0)
  })

  it('refuses an unknown, discounted or inconsistent price before reserving a batch', () => {
    const summary = run(...[null, 0, 100, 600, 400].map((costCents, i) =>
      check('request-' + i, 199, { costCents, draftId:'one-draft' })))
    assert.deepEqual(summary.results.map(item => item.status), ['blocked', 'blocked', 'blocked', 'blocked', 'fresh'])
    assert.equal(summary.spentCents, 400)
    assert.equal(summary.batches, 1)
  })

  it('deducts one conservative expense from existing P&L margins and flags losses without charging validation', () => {
    for (const [submitted, mailed, contribution] of [
      [2, 1, -535], [2, 2, -70], [3, 3, 395], [10, 10, 3650], [199, 60, 23900],
      [250, 250, 74750], [1000, 1000, 159000], [199, 0, -4000],
    ]) {
      const [result] = run(check('mailing', submitted, { mailed })).results
      assert.equal(result.status, 'fresh')
      assert.equal(result.contributionMills, contribution)
      assert.equal(result.manualReview, contribution < 0)
      assert.equal(result.feeCents, 0)
      assert.equal(result.creditCents, 0)
    }
  })
})

describe('cumulative validation rehearsal', () => {
  it('counts failed and cancelled runs once per draft across revisions, request IDs and case changes', () => {
    for (const outcome of ['failed', 'cancelled'] as const) {
      const first = check('one', 199, { outcome, mailed:0 })
      const summary = run(first, first, check('two', 10, { draftId:first.draftId }),
        check('three', 1000, { revision:2, draftId:first.draftId.toUpperCase() }))
      assert.deepEqual(summary.results.map(item => item.status), ['fresh', 'replay', 'blocked', 'blocked'])
      assert.equal(summary.results[0].contributionMills, -4000)
      assert.equal(summary.results[0].manualReview, true)
      assert.equal(summary.batches, 1)
      assert.equal(summary.spentCents, 400)
    }
  })

  it('stops at five batches even with money left and still allows verified reuse', () => {
    const attempts = Array.from({ length:6 }, (_, i) => check('batch-' + i))
    const summary = run(...attempts, check('reused', 1, { eligibleReuse:true }))
    assert.equal(summary.batches, 5)
    assert.equal(summary.remainingCents, 1500)
    assert.equal(summary.results[5].status, 'blocked')
    assert.equal(summary.results[6].status, 'reused')
  })

  it('rejects excess exposure and accepts exactly $20 across four drafts before the count limit', () => {
    const summary = run(check('a', 1000), check('b', 1000), check('c', 199), check('over', 1000),
      check('d', 999), check('e', 2))
    assert.deepEqual(summary.results.map(item => item.status), ['fresh', 'fresh', 'fresh', 'blocked', 'fresh', 'blocked'])
    assert.equal(summary.batches, 4)
    assert.equal(summary.spentCents, 2000)
    assert.equal(summary.remainingCents, 0)
  })

  it('holds uncertain expense across all drafts until a matching resolution without resetting a reservation', () => {
    const unknown = check('uncertain', 1000, { outcome:'uncertain', mailed:0 })
    const held = [unknown, check('blocked'), check('reuse', 1, { eligibleReuse:true }), resolve('wrong', 'absent', 0)]
    const before = run(...held)
    assert.ok(before.unresolved)
    assert.equal(before.spentCents, 600)
    assert.equal(before.results[0].contributionMills, null)
    assert.ok(before.results[0].manualReview)
    assert.deepEqual(before.results.map(item => item.status), ['fresh', 'blocked', 'reused', 'blocked'])

    const settlement = resolve('settled', unknown.id, 0)
    const after = run(...held, settlement, settlement, resolve('again', unknown.id, 0),
      check('retry', 10, { draftId:unknown.draftId, revision:2 }), check('blocked'), check('new'))
    assert.equal(after.unresolved, false)
    assert.deepEqual(after.results.slice(4).map(item => item.status),
      ['resolved', 'replay', 'blocked', 'blocked', 'replay', 'fresh'])
    assert.equal(after.spentCents, 700)
    assert.equal(after.batches, 2)
  })

  it('records a reconciled overrun once without allowing a further batch or negative balance', () => {
    const uncertain = check('third', 1000, { mailed:0, outcome:'uncertain' })
    const settlement = resolve('cost', uncertain.id, 900)
    const summary = run(check('first', 1000), check('second', 1000), uncertain, settlement, settlement, check('more'))
    assert.equal(summary.spentCents, 2100)
    assert.equal(summary.results[3].costCents, 300)
    assert.ok(summary.results[3].manualReview)
    assert.equal(summary.results[4].costCents, 0)
    assert.equal(summary.results[5].status, 'blocked')
    assert.equal(summary.remainingCents, 0)
    assert.equal(summary.batches, 3)
  })

  it('replays immutable inputs deterministically and rejects changed requests sharing an ID', () => {
    const first = Object.freeze(check('original'))
    const events = Object.freeze([first, { ...first, standalone:false }, check('original', 1000), first])
    const summary = simulatePilotValidation(events)
    assert.deepEqual(summary.results.map(item => item.status), ['fresh', 'replay', 'blocked', 'replay'])
    assert.equal(summary.spentCents, 100)
    assert.equal(summary.batches, 1)
    assert.ok(summary.results.every(item => item.feeCents === 0 && item.creditCents === 0))
    assert.deepEqual(simulatePilotValidation(events), summary)
  })

  it('rejects malformed or injected history rather than treating it as a fresh budget', () => {
    for (const changes of [
      { revision:0 }, { draftId:' padded' }, { id:'' }, { submitted:2.5 }, { mailed:NaN }, { costCents:-1 },
      { costCents:Infinity }, { costCents:100.5 }, { costCents:Number.MAX_SAFE_INTEGER }, { paidValidation:true },
      { provider:'live' }, { type:'reset' }, { format:'letter' }, { outcome:'refund' },
    ]) {
      const invalid = { ...check('bad'), ...changes }
      assert.throws(() => run(check('first'), invalid as PilotValidationEvent), ZodError)
    }
    assert.throws(() => run(resolve('bad', 'missing', -1)), ZodError)
    assert.throws(() => simulatePilotValidation({} as PilotValidationEvent[]), ZodError)
  })
})
