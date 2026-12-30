import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import { creationWindow, listTime } from '@/lib/mailing-lists-utils/dates'
import { filterSortPaginateLists } from '@/lib/mailing-lists-utils'
import { filterProblem } from '@/lib/mailing-lists-utils/filters'
import type { AdvancedSearchCriteria as Criteria, SupabaseListWithJoins as List } from '@/lib/mailing-lists-utils/types'

const base: Criteria = {
  columnFilters: [], tagFilter: { tags: [], matchType: 'any' }, listFilter: null,
  mailingHistoryFilter: null, recordCountFilter: null, logicalOperator: 'AND',
}
function row(id: string, name: string, count: number, tags: string[] = []): List {
  return { id, name, record_count: count, created_at: '2026-10-01T00:00:00Z', updated_at: null,
    created_by: null, tags: tags.map(id => ({ tag: { id, name: 'Example' } })) }
}
const source = [row('C', 'Pine', 100, ['a', 'b']), row('D', 'Ash 10', 100), row('B', 'Oak', 3, ['b']), row('A', 'Ash 2', 0, ['a'])]
const ids = (criteria: Partial<Criteria> = {}, lists = source, searchQuery = '') =>
  filterSortPaginateLists(lists, { criteria: { ...base, ...criteria }, searchQuery,
    sortBy: { column: 'id', direction: 'asc' } }).items.map(item => item.id)
const name = (value: string, operator = 'contains', id = 1) => ({ column: 'name', value, operator, id })

describe('Mailing list filters and ordering', () => {
  it('applies tag matches by identity and combines groups without replacing the search', () => {
    const tags = ['a', 'b']
    assert.deepEqual(ids({ tagFilter: { tags, matchType: 'any' } }), ['A', 'B', 'C'])
    assert.deepEqual(ids({ tagFilter: { tags, matchType: 'all' } }), ['C'])
    const criteria = {
      tagFilter: { tags, matchType: 'all' as const }, columnFilters: [name(' ash '), name('10', 'contains', 2)],
      listFilter: ['B'],
    }
    assert.deepEqual(ids(criteria), [])
    assert.deepEqual(ids({ ...criteria, logicalOperator: 'OR' }), ['A', 'B', 'C', 'D'])
    assert.deepEqual(ids({ ...criteria, logicalOperator: 'OR' }, source, ' OaK '), ['B'])
    assert.deepEqual(ids({ columnFilters: [name('ash'), name('10', 'contains', 2)] }), ['D'])
    assert.deepEqual(ids({ columnFilters: [name('oAk', 'not_equals')] }), ['A', 'C', 'D'])
    assert.deepEqual(ids({ columnFilters: [name('oak', 'equals')] }), ['B'])
    assert.deepEqual(ids({ tagFilter: { tags: ['undefined'], matchType: 'any' } },
      [{ ...source[0], tags: [{ tag: null }] }]), [])
  })

  it('requires complete conditions even for an OR expression and keeps 0 in inclusive ranges', () => {
    const between = (a: number, b: number): Partial<Criteria> => ({ recordCountFilter: { type: 'range', range: [a, b] } })
    assert.deepEqual(ids(between(0, 0)), ['A'])
    assert.deepEqual(ids(between(3, 100)), ['B', 'C', 'D'])
    assert.deepEqual(ids({ ...between(0, 3), listFilter: ['A', 'D'] }), ['A'])
    const invalid: Partial<Criteria>[] = [
      between(NaN, 30), between(2, 1), between(-1, 0), between(0, 1.5),
      { columnFilters: [name('   ')] }, { columnFilters: [name('x', 'none')] },
      { columnFilters: [{ ...name('x'), column: 'address' }] }, { mailingHistoryFilter: { type: 'not_mailed' } },
      { recordCountFilter: { type: 'random', count: 0 } }, { recordCountFilter: { type: 'top', count: 1.2 } },
      { recordCountFilter: { type: 'top', count: Number.MAX_SAFE_INTEGER + 1 } },
    ]
    for (const criteria of invalid) {
      assert.ok(filterProblem({ ...base, ...criteria }))
      assert.deepEqual(ids({ ...criteria, logicalOperator: 'OR', listFilter: ['A'] }), [])
    }
  })

  it('applies limits to whole lists after conditions and before sorting or paging', () => {
    const rows = Array.from({ length: 64 }, (_, i) => row(String(i).padStart(2, '0'), 'Shared', i % 4))
    const backwards = [...rows].reverse()
    for (const type of ['top', 'random'] as const) {
      const criteria: Criteria = { ...base, recordCountFilter: { type, count: 23 } }
      const page = (source: List[], page: number, direction: 'asc' | 'desc' = 'asc') =>
        filterSortPaginateLists(source, { criteria, sortBy: { column: 'id', direction }, page, pageSize: 20 })
      const first = page(rows, 1), last = page(rows, 2)
      assert.equal(first.total, 23)
      assert.equal(last.items.length, 3)
      const all = [...first.items, ...last.items].map(item => item.id)
      assert.equal(new Set(all).size, 23)
      assert.deepEqual(first, page(backwards, 1))
      assert.deepEqual(last, page(backwards, 2))
      assert.deepEqual(page(backwards, 1, 'desc').items.map(item => item.id), [...all].reverse().slice(0, 20))
    }
    assert.deepEqual(ids({ recordCountFilter: { type: 'top', count: 1 } }), ['C'])
    assert.deepEqual(ids({ recordCountFilter: { type: 'top', count: 1 } }, source, 'ash'), ['D'])
    assert.equal(rows[0].id, '00')
  })

  it('orders count and dates in either direction with a stable ID tie and unknown dates last', () => {
    const sort = (column: string, direction: 'asc' | 'desc', rows = source) =>
      filterSortPaginateLists(rows, { criteria: base, sortBy: { column, direction } }).items.map(item => item.id)
    assert.deepEqual(sort('name', 'asc'), ['A', 'D', 'B', 'C'])
    for (const key of ['recordCount', 'record_count']) {
      assert.deepEqual(sort(key, 'desc'), ['C', 'D', 'B', 'A'])
      assert.deepEqual(sort(key, 'asc'), ['A', 'B', 'C', 'D'])
    }
    const stamps = [null, '2026-01-01T02:00:00+03:00', '2026-01-01T00:00:00Z', 'wrong']
    const rows = source.map((r, i) => ({ ...r, created_at: stamps[i], updated_at: stamps[i] }))
    for (const key of ['createdAt', 'created_at', 'modifiedDate', 'updated_at']) {
      assert.deepEqual(sort(key, 'desc', rows), ['B', 'D', 'A', 'C'])
      assert.deepEqual(sort(key, 'asc', rows), ['D', 'B', 'A', 'C'])
    }
  })

  it('uses local calendar boundaries across years, leap days and offset timestamps', () => {
    const jan = new Date(2026, 0, 9, 16)
    assert.equal(creationWindow('all-time', jan), null)
    const dec = creationWindow('last-month', jan)!
    assert.equal(dec.start, new Date(2025, 11, 1).getTime())
    assert.equal(dec.end, new Date(2026, 0, 1).getTime())
    assert.equal(creationWindow('last-month', new Date(2024, 2, 1))!.end - 1, new Date(2024, 1, 29, 23, 59, 59, 999).getTime())
    for (const [period, days] of [['last-7-days', 7], ['last-30-days', 30], ['last-90-days', 90], ['today', 1]] as const) {
      const last = new Date(2026, 2, 10, 12)
      assert.deepEqual(creationWindow(period, last), { start: new Date(2026, 2, 11 - days).getTime(), end: last.getTime() + 1 })
    }
    assert.equal(creationWindow('this-month', jan)!.start, dec.end)
    assert.equal(creationWindow('this-year', jan)!.start, dec.end)
    assert.equal(listTime('2025-12-31T23:30:00-04:00'), Date.UTC(2026, 0, 1, 3, 30))
    for (const bad of [null, undefined, 'not-a-date', '2026-02-30T00:00:00Z']) assert.equal(listTime(bad), null)
  })
})
