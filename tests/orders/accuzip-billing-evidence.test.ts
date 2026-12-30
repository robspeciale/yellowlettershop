import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import { simulateAccuzipBilling, type BillingJob } from '@/lib/orders/accuzip-billing-evidence'

const start = Date.UTC(2026, 0, 1)
const cutoff = Date.UTC(2026, 1, 15)
type Receipt = NonNullable<BillingJob['receipts']>[number]
function event(id: string, changes: Partial<Receipt> = {}): Receipt {
  return { id, atMs: start, kind: 'list', outcome: 'success', rowsVerified: true, ...changes }
}
function job(index: number, receipts: Receipt[] | null = []): BillingJob {
  return {
    guid: '00000000-0000-4000-a000-' + String(index).padStart(12, '0'),
    createdAtMs: start, estimatedCents: 137, receipts,
  }
}
const run = (...jobs: BillingJob[]) => simulateAccuzipBilling(jobs, start + 1)

describe('AccuZIP synthetic billing evidence', () => {
  it('counts one full estimate per original job, separating a replay, a repeat and a new upload', () => {
    const original = job(1, [event('a')])
    const replay = { ...original, guid: original.guid.toUpperCase() }
    const single = run(original, replay)
    assert.equal(single.jobs, 1)
    assert.equal(single.knownFirstFullCents, 137)
    assert.equal(single.review, false)
    const multiple = run(original, replay, job(1, [event('b', { kind: 'zip' })]), job(2, [event('c')]))
    assert.equal(multiple.jobs, 2)
    assert.equal(multiple.downloaded, 2)
    assert.equal(multiple.knownFirstFullCents, 274)
    assert.deepEqual(multiple.results.map(r => r.repeatDownloads), [1, 0])
    assert.equal(multiple.review, true)
    assert.equal(original.receipts?.length, 1)
    assert(!JSON.stringify(multiple).includes(original.guid))
  })

  it('excludes previews and keeps document evidence separate from complete data', () => {
    const preview = event('preview', { kind: 'preview' })
    const document = event('document', { kind: 'document' })
    const result = run(job(1, [preview]), job(2, [preview, document]))
    assert.equal(result.downloaded, 1)
    assert.equal(result.knownFirstFullCents, 0)
    assert(result.results.every(r => !r.rowsVerified && r.review))
    const verified = run(job(2, [preview, document, event('results', { kind: 'zip' })]))
    assert(verified.results[0].rowsVerified)
    assert.equal(verified.downloaded, 1)
    assert.equal(verified.knownFirstFullCents, 137)
    assert.equal(verified.results[0].repeatDownloads, 0)
    const unverified = run(job(1, [event('results', { rowsVerified: false })]))
    assert.equal(unverified.knownFirstFullCents, 137)
    assert.equal(unverified.results[0].rowsVerified, false)
    assert(unverified.review)
  })

  it('compares distinct jobs below, at and above half without rounding or assigning penalties', () => {
    const complete = (i: number) => job(i, [event('ok')])
    for (const [total, count, ratio] of [
      [0, 0, 'no_jobs'], [3, 1, 'below_half'], [4, 2, 'half'], [3, 2, 'above_half'],
    ] as const) {
      const jobs = Array.from({ length: total }, (_, i) => i < count ? complete(i) : job(i))
      const result = run(...jobs, ...jobs)
      assert.equal(result.jobs, total)
      assert.equal(result.downloaded, count)
      assert.equal(result.ratio, ratio)
      assert.equal(result.review, ratio !== 'above_half')
      assert.equal(result.knownFirstFullCents, count * 137)
    }
  })

  it('budgets a full JSON response once without claiming download qualification', () => {
    const json = event('api', { kind: 'json' })
    const result = run(job(1, [json, json]), job(2, [json, event('zip', { kind: 'zip' })]))
    assert.equal(result.ratio, 'unresolved')
    assert.equal(result.budgetedFirstFullCents, 274)
    assert.equal(result.knownFirstFullCents, 0)
    assert.equal(result.downloaded, 1)
    assert.equal(result.unresolved, 1)
    assert(result.results.every(r => r.review && r.rowsVerified && r.repeatDownloads === null))
    const otherEvidence = run(job(1, [json, event('doc', { kind: 'document' })]))
    assert.equal(otherEvidence.ratio, 'above_half')
    assert.equal(otherEvidence.budgetedFirstFullCents, 137)
    assert(otherEvidence.review)
  })

  it('distinguishes ordinary quotes from unfulfilled or uncertain advanced quotes', () => {
    const quote = event('ordinary', { kind: 'quote' })
    const advanced = event('advanced', { kind: 'advanced-quote' })
    const result = run(job(1, [quote]), job(2, [advanced]), job(3, [advanced, event('ok')]),
      job(4, [{ ...advanced, outcome: 'unknown' }, event('ok')]))
    assert.deepEqual(result.results.map(r => r.advancedQuoteReview), [false, true, false, true])
    assert.equal(result.downloaded, 2)
    assert.equal(result.ratio, 'half')
    assert.equal(result.budgetedFirstFullCents, 274)
    assert(result.review)
  })

  it('holds missing, uncertain, failed and partial evidence even with a majority confirmed', () => {
    const complete = [job(1, [event('a')]), job(2, [event('b')])]
    for (const receipts of [null, ...(['unknown','failed','partial'] as const).map(outcome => [event('c', { outcome })])]) {
      const result = run(...complete, job(3, receipts))
      const failed = receipts?.[0].outcome === 'failed'
      assert.equal(result.ratio, failed ? 'above_half' : 'unresolved')
      assert.equal(result.results[2].failedCalls, failed ? 1 : 0)
      assert.equal(result.budgetedFirstFullCents, failed || !receipts ? 274 : 411)
      assert.equal(result.downloaded, 2)
      assert.equal(result.results[2].firstFullEstimateCents, null)
      assert.equal(result.results[2].rowsVerified, false)
      assert(result.review)
    }
    const unquoted = run({ ...complete[0], estimatedCents: null })
    assert.equal(unquoted.results[0].firstFullEstimateCents, null)
    assert(unquoted.review)
  })

  it('uses the original 45-day deadline and holds at the exact cutoff and beyond', () => {
    for (const offset of [-1, 0, 1]) {
      const now = cutoff + offset
      const result = simulateAccuzipBilling([job(1, [event('call', { atMs: now })])], now)
      const first = result.results[0]
      assert.equal(first.deadlineMs, cutoff)
      assert.equal(first.retrievalHold, offset >= 0)
      assert.equal(first.rowsVerified, offset < 0)
      assert.equal(first.downloaded, offset < 0)
      assert.equal(result.budgetedFirstFullCents, 137)
      assert.equal(result.knownFirstFullCents, offset < 0 ? 137 : 0)
      assert.equal(result.review, offset >= 0)
    }
    const prior = job(1, [event('original', { atMs: cutoff - 1 }), event('late', { atMs: cutoff + 1 })])
    const after = simulateAccuzipBilling([prior], cutoff + 1)
    assert(after.results[0].retrievalHold)
    assert.equal(after.results[0].deadlineMs, cutoff)
    assert.equal(after.knownFirstFullCents, 0)
    assert.equal(after.budgetedFirstFullCents, 137)
    assert.equal(after.results[0].repeatDownloads, null)
    assert.equal(after.downloaded, 1)
    assert(after.review)
  })

  it('rejects conflicts, invalid amounts, impossible dates and unsafe totals', () => {
    const first = job(1, [event('same')])
    for (const other of [
      job(1, [event('same', { kind: 'document' })]), { ...first, createdAtMs: start - 1 },
      { ...first, estimatedCents: 138 }, { ...first, receipts: null },
      job(2, [event('outside', { atMs: start - 1 })]), job(2, [event('future', { atMs: start + 2 })]),
      { ...job(2), createdAtMs: start + 2 }, { ...job(2), estimatedCents: 3.5 },
      { ...job(2, [event('unsafe')]), estimatedCents: Number.MAX_SAFE_INTEGER },
    ]) assert.throws(() => run(first, other))
    assert.throws(() => simulateAccuzipBilling([first], NaN))
    assert.throws(() => simulateAccuzipBilling([first], 8_640_000_000_000_001))
  })
})
