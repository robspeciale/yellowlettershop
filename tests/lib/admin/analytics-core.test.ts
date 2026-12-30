import { describe, it } from 'mocha'
import { strict as assert } from 'assert'
import {
  netRevenue,
  revenueByDay,
  topCustomerTotals,
  type RevenueOrderRow,
} from '../../../lib/admin/analytics-core'

// Money on orders is stored in DOLLARS (numeric). The dead payment_transactions
// code these functions replace stored CENTS and divided by 100 — these tests
// exist to pin that the division must NOT come along with the port.
// No updated_at anywhere: orders has no such column (selecting one zeroes the
// whole query) — the fallback chain is captured_at → created_at only.
const rows = [
  { amount_captured: 217.5, captured_at: '2026-08-01T10:00:00Z', created_by: 'u1' },
  { amount_captured: 100, amount_refunded: 25, captured_at: '2026-08-01T12:00:00Z', created_by: 'u2' },
  { amount_captured: 50, captured_at: null, created_at: '2026-08-02T09:00:00Z', created_by: 'u1' },
  { amount_captured: null, created_at: '2026-08-02T09:00:00Z', created_by: 'u3' },
]

describe('analytics-core', () => {
  it('netRevenue sums dollars minus refunds, no cents conversion', () => {
    assert.equal(netRevenue(rows), 217.5 + 100 + 50 - 25)
  })

  // All three aggregates net refunds, so the daily series always sums to the
  // headline netRevenue figure. A refund is attributed to the original capture
  // date (sale-date attribution), which is why 2026-08-01 shows 292.5 not 317.5.
  it('revenueByDay buckets by capture date with fallbacks, nets refunds, skips uncaptured', () => {
    assert.deepEqual(revenueByDay(rows), [
      { date: '2026-08-01', revenue: 292.5, orders: 2 },
      { date: '2026-08-02', revenue: 50, orders: 1 },
    ])
  })

  it('daily series sums to netRevenue', () => {
    const dailyTotal = revenueByDay(rows).reduce((s, d) => s + d.revenue, 0)
    assert.equal(dailyTotal, netRevenue(rows))
  })

  it('topCustomerTotals groups by created_by, nets refunds, sorted desc', () => {
    assert.deepEqual(topCustomerTotals(rows), [
      { userId: 'u1', total: 267.5, orderCount: 2 },
      { userId: 'u2', total: 75, orderCount: 1 },
    ])
  })

  it('handles an empty result set without throwing', () => {
    assert.equal(netRevenue([]), 0)
    assert.deepEqual(revenueByDay([]), [])
    assert.deepEqual(topCustomerTotals([]), [])
  })

  const sale = { captured_at:'2026-12-31T23:00:00Z', created_by:'u1', amount_captured:0.10 }

  it('adds whole cents and keeps fully refunded captures in the count', () => {
    const amounts = [sale, { ...sale, amount_captured:0.30, amount_refunded:0.10 },
      { ...sale, amount_captured:0.19, amount_refunded:0.19 }]
    assert.equal(netRevenue(amounts),0.30)
    assert.deepEqual(revenueByDay(amounts),[{ date:'2026-12-31', revenue:0.30, orders:3 }])
    assert.deepEqual(topCustomerTotals(amounts),[{ userId:'u1', total:0.30, orderCount:3 }])
    assert.equal(netRevenue(Array.from({length:1001},()=>sale)),100.10)
  })

  it('uses the UTC capture day for refunds and the UTC creation day only for a missing capture date', () => {
    const amounts = [
      { ...sale, captured_at:'2026-12-31T19:00:00-05:00', created_at:'2026-12-20T00:00:00Z', amount_refunded:0.02 },
      { ...sale, captured_at:'2027-01-01T00:30:00.123456+01:00' },
      { ...sale, captured_at:null, created_at:'2027-01-01T01:59:59.999+02:00' },
      { ...sale, captured_at:undefined, created_at:'2027-01-31T23:30:00-01:00' },
    ]
    assert.deepEqual(revenueByDay(amounts),[
      { date:'2026-12-31', revenue:0.20, orders:2 },
      { date:'2027-01-01', revenue:0.08, orders:1 },
      { date:'2027-02-01', revenue:0.10, orders:1 },
    ])
  })

  it('refuses missing, malformed or ambiguous days instead of using the creation date for invalid captures', () => {
    for (const captured_at of ['', 'bad','2026-02-29T01:00:00Z','2026-12-31T10:00:00','2027-02-01T00:00:00+26:00']) {
      assert.throws(()=>revenueByDay([{ ...sale, captured_at, created_at:sale.captured_at }]))
    }
    assert.throws(()=>revenueByDay([{ ...sale, captured_at:null }]))
  })

  it('ranks equal cents by customer ID regardless of input order', () => {
    const amounts = [{ ...sale, created_by:'u2', amount_captured:0.20 }, { ...sale, created_by:'u2' },
      { ...sale, amount_captured:0.30 }, { ...sale, created_by:'u3', amount_captured:0.31 }]
    const expected = [
      { userId:'u3', total:0.31, orderCount:1 },
      { userId:'u1', total:0.30, orderCount:1 },
      { userId:'u2', total:0.30, orderCount:2 },
    ]
    assert.deepEqual(topCustomerTotals(amounts),expected)
    assert.deepEqual(topCustomerTotals([...amounts].reverse()),expected)
  })

  it('keeps customer keys separate from inherited object properties', () => {
    const keys = ['__proto__','constructor','toString']
    assert.deepEqual(topCustomerTotals(keys.map(created_by=>({ ...sale,created_by }))),
      keys.map(userId=>({ userId,total:0.10,orderCount:1 })))
  })

  for (const calculate of [netRevenue,revenueByDay,topCustomerTotals]) {
    it(calculate.name+' rejects invalid money, over-refunds and unsafe or unrepresentable totals', () => {
      for (const value of [NaN,Infinity,-1,0.001,'1',Number.MAX_SAFE_INTEGER]) {
        for (const field of ['amount_captured','amount_refunded']) {
          const invalid = { ...sale, [field]:value } as RevenueOrderRow
          assert.throws(()=>calculate([sale,invalid]))
        }
      }
      assert.throws(()=>calculate([{ ...sale,amount_captured:null,amount_refunded:0.01 }]))
      assert.throws(()=>calculate([{ ...sale,amount_refunded:0.11 }]))
      assert.throws(()=>calculate([50_000_000_000_000,50_000_000_000_000].map(amount_captured=>({ ...sale,amount_captured }))))
      assert.throws(()=>calculate([90_071_992_547_409.89,0.01].map(amount_captured=>({ ...sale,amount_captured }))))
    })
  }
})
