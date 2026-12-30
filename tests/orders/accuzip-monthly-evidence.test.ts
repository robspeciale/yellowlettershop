import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import { simulateAccuzipBilling, type BillingJob } from '@/lib/orders/accuzip-billing-evidence'
import { MAX_ROWS } from '@/lib/orders/accuzip-intake'
import { providerAvailable } from '@/lib/orders/accuzip-mode'
import { headerRows } from '@/lib/orders/accuzip-pricing'
import { estimateValidationCents, pilotValidationPolicy } from '@/lib/orders/pilot-validation'

// One fictional account, one closed UTC month. No supplier schedule, customer billing or trial state.
const start = Date.UTC(2030, 2, 1)
const end = Date.UTC(2030, 3, 1)
type Receipt = NonNullable<BillingJob['receipts']>[number]
function event(id: string, kind: Receipt['kind'] = 'list'): Receipt {
  return { id, atMs: start, kind, outcome: 'success', rowsVerified: kind === 'list' || kind === 'zip' }
}
function job(n: number, receipts: BillingJob['receipts'] = [], estimatedCents: number | null = 400): BillingJob {
  return { guid: '00000000-0000-4000-a000-' + String(n).padStart(12, '0'), createdAtMs: start, receipts, estimatedCents }
}

function month(input: BillingJob[], scenario: 'ordinary' | 'fictional-test-month' = 'ordinary') {
  const summary = simulateAccuzipBilling(input, end - 1)
  const originals = new Map<string, number | null>()
  const transfers = new Map<string, string>()
  let advanced = false
  let uncertain = !summary.jobs || summary.results.some(r =>
    r.failedCalls || r.repeatDownloads !== 0 || (r.downloaded && !r.rowsVerified))
  for (const row of input) {
    if (row.createdAtMs < start) throw Error('Different reporting period')
    const key = row.guid.toLowerCase()
    originals.set(key, row.estimatedCents)
    for (const receipt of row.receipts ?? []) {
      if (receipt.kind === 'quote' || receipt.kind === 'preview') continue
      if (receipt.kind === 'advanced-quote') {
        advanced ||= receipt.outcome === 'success'
        uncertain ||= receipt.outcome !== 'success'
        continue
      }
      if (transfers.has(receipt.id) && transfers.get(receipt.id) !== key) uncertain = true
      transfers.set(receipt.id, key)
    }
  }
  const waived = scenario === 'fictional-test-month'
  const below = summary.ratio === 'below_half'
  // The existing evaluator preserves the order of first appearance for each distinct job.
  const undownloaded = [...originals.values()].filter((_, index) => !summary.results[index].downloaded)
  uncertain ||= [...originals.values()].includes(null)
  // Do not invent a rounding policy for fractional cents.
  uncertain ||= !waived && below && undownloaded.some(cents => cents !== null && cents % 10 !== 0)
  const fee = !waived && below ? undownloaded.reduce<number>((sum, cents) => sum + (cents ?? 0) / 10, 0) : 0
  const subtotal = waived ? 0 : summary.knownFirstFullCents + fee
  uncertain ||= !Number.isSafeInteger(subtotal)
  return {
    ratio: summary.ratio,
    review: summary.review || uncertain,
    feeCents: uncertain ? null : fee,
    subtotalBeforeExtrasCents: uncertain ? null : subtotal,
    possibleStack: uncertain ? null : !waived && below && advanced,
  }
}

describe('AccuZIP fictional month-end clarifications', () => {
  it('keeps both possible header interpretations apart from YLS intake and pilot limits', () => {
    const within = (records: number) => Number.isSafeInteger(records) && records >= 3 && records <= 1_000_000
    for (const [details, withoutHeader, withHeader] of [
      [1, false, false], [2, false, true], [3, true, true], [4, true, true],
      [999_999, true, true], [1_000_000, true, false], [1_000_001, false, false],
    ] as const) {
      assert.equal(within(details), withoutHeader)
      assert.equal(within(details + headerRows), withHeader)
      assert.equal(providerAvailable(details, { ACCUZIP_API_KEY: 'fictional' }), false)
    }
    assert.equal(MAX_ROWS, 100_000)
    for (const count of [1, 2, 3, 1000, 1001, MAX_ROWS, MAX_ROWS + 1]) {
      assert.equal(estimateValidationCents(count) !== null, count >= 2 && count <= 1000)
    }
  })

  it('counts each original job once and applies the fractional cost only to undownloaded jobs', () => {
    const full = job(1, [event('full'), event('full')])
    const remaining = Array.from({ length: 10 }, (_, i) => job(i + 2, [event('status', 'quote')]))
    const replay = { ...full, guid: full.guid.toUpperCase() }
    assert.deepEqual(month([full, replay, ...remaining, ...remaining]), {
      ratio: 'below_half', review: true, feeCents: 400, subtotalBeforeExtrasCents: 800, possibleStack: false,
    })
    assert.equal(month([full, job(2, [], 120), job(3, [], 730)]).subtotalBeforeExtrasCents, 485)
  })

  it('uses the monthly download count for both triggers and keeps the equality conflict under review', () => {
    for (const count of [0, 1, 2, 3]) {
      const jobs = Array.from({length: 4}, (_, n) =>
        job(n, n < count ? [event('file-' + n)] : [event('advanced-' + n, 'advanced-quote')]))
      const result = month(jobs)
      assert.equal(result.feeCents, count < 2 ? (4 - count) * 40 : 0)
      assert.equal(result.possibleStack, count < 2)
      assert.equal(result.subtotalBeforeExtrasCents, count * 400 + (result.feeCents ?? 0))
      assert(result.review)
    }
    const one = job(1, [event('first')])
    assert.equal(month([one, job(2)]).review, true)
    assert.equal(month([one, job(2, [event('second')]), job(3)]).review, false)
    assert.equal(month([one, job(2), job(3), job(4, [event('advanced', 'advanced-quote')])]).possibleStack, true)
  })

  it('models the test-month waiver without activating anything or removing evidence holds', () => {
    const jobs = [job(1, [event('download')]), job(2, [event('a', 'advanced-quote')]), job(3)]
    assert.deepEqual(month(jobs, 'fictional-test-month'), {
      ratio: 'below_half', review: true, feeCents: 0, subtotalBeforeExtrasCents: 0, possibleStack: false,
    })
    assert.equal(month(jobs).possibleStack, true)
    assert.equal(month([job(1, null)], 'fictional-test-month').subtotalBeforeExtrasCents, null)
    assert.equal(pilotValidationPolicy.freeMonthStarted, false)
    assert.equal(pilotValidationPolicy.pilotOpen, false)
    assert.equal(pilotValidationPolicy.paidValidation, false)
    assert.equal(pilotValidationPolicy.feeCents, 0)
    assert.equal(pilotValidationPolicy.creditCents, 0)
  })

  it('holds missing or ambiguous evidence, repeated transfers and unresolved cents', () => {
    const full = job(1, [event('a')])
    for (const rows of [
      [], [job(1, null)], [job(1, [], null)], [job(1, [], 137), job(2, [], 133)],
      [job(1, [event('json', 'json')])], [job(1, [event('document', 'document')])],
      [full, job(2, [event('a')])], [full, job(1, [event('b', 'zip')])],
      [full, job(1, [{ ...event('advanced', 'advanced-quote'), outcome: 'unknown' }])],
      [job(1, [{ ...event('a'), outcome: 'failed' }])],
      [job(1, [{ ...event('a'), outcome: 'partial' }])],
    ] as BillingJob[][]) {
      const result = month(rows)
      assert(result.review)
      assert.equal(result.feeCents, null)
      assert.equal(result.subtotalBeforeExtrasCents, null)
      assert.equal(result.possibleStack, null)
    }
    assert.throws(() => month([full, job(1, [event('a', 'zip')])]), /Conflicting/)
  })

  it('rejects jobs and receipts outside the fictional reporting month', () => {
    const last = { ...event('last'), atMs: end - 1 }
    assert.equal(month([job(1, [last])]).subtotalBeforeExtrasCents, 400)
    assert.throws(() => month([{ ...job(1), createdAtMs: start - 1 }]), /period/)
    assert.throws(() => month([{ ...job(1), createdAtMs: end }]), /cutoff/)
    assert.throws(() => month([job(1, [{ ...last, atMs: end }])]), /Conflicting/)
  })
})
