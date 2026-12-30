import { strict as assert } from 'node:assert'
import { mapSupabaseListToUI } from '@/lib/mailing-lists-utils/mappers'
import { applyAdvancedBooleanFilters } from '@/lib/mailing-lists-utils/filters'
import type { SupabaseListWithJoins } from '@/lib/mailing-lists-utils/types'

describe('Campaign links in list history', () => {
  it('holds old mailing-history searches, including the never-mailed condition, until cleared', () => {
    const list = { id: 'sample', campaigns: [{ sent_at: new Date().toISOString() }] } as unknown as SupabaseListWithJoins
    for (const type of ['not_mailed', 'in_last', 'more_than', 'between_dates']) {
      const criteria = { columnFilters: [], tagFilter: { tags: [], matchType: 'any' }, recordCountFilter: null, listFilter: [list.id], logicalOperator: 'OR',
        mailingHistoryFilter: { type, days: 14 } } as Parameters<typeof applyAdvancedBooleanFilters>[1]
      assert.equal(applyAdvancedBooleanFilters(list, criteria), false)
      assert.equal(applyAdvancedBooleanFilters({ ...list, campaigns: [] }, criteria), false)
      assert.equal(applyAdvancedBooleanFilters(list, { ...criteria, mailingHistoryFilter: null }), true)
    }
  })

  it('does not promote a campaign timestamp or supplier reference to a mailing or order', () => {
    const date = '2026-12-01T12:00:00Z'
    const campaigns = [
      { id: 'a', created_at: date, scheduled_at: date },
      { id: 'b', vendor_order_id: 'vendor', completed_at: date },
      { id: 'c', active_order_id: 'order', sent_at: date },
      { id: 'c' }, {},
    ]
    const mapped = mapSupabaseListToUI({ campaigns } as unknown as SupabaseListWithJoins)
    assert.deepEqual(mapped.campaigns.map(c => [c.id, c.orderId, c.mailedDate]),
      [['a', '', ''], ['b', '', ''], ['c', 'order', '']])
    assert.equal(mapped.campaigns[2].sentAt, date)
  })
})
