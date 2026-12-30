import type { AdvancedSearchCriteria, UIMailingList, SupabaseListWithJoins } from './types'
import { mapSupabaseListsToUI } from './mappers'
import { applyAdvancedBooleanFilters, filterProblem } from './filters'
import { creationWindow, listTime } from './dates'
import { seededSample } from './utils'

const names = new Intl.Collator('en-US', { sensitivity: 'base', numeric: true })
const byId = (a: { id: string }, b: { id: string }) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0

function value(item: UIMailingList, column: string): string | number | null {
  switch (column) {
    case 'id': return item.id
    case 'name': return item.name
    case 'createdBy': return item.createdBy || null
    case 'modifiedBy': return item.modifiedBy || null
    case 'record_count':
    case 'recordCount': return item.recordCount
    case 'created_at':
    case 'createdAt': return listTime(item.createdAt)
    case 'updated_at':
    case 'modifiedDate': return listTime(item.modifiedDate)
    default: throw Error('Unsupported list sort')
  }
}

function sortLists(lists: UIMailingList[], sort: { column: string; direction: 'asc' | 'desc' }) {
  const multiplier = sort.direction === 'asc' ? 1 : -1
  // Parse each timestamp once. Missing dates remain last in both directions.
  return lists.map(item => ({ item, field: value(item, sort.column) })).sort((a, b) => {
    if (a.field === null || b.field === null) {
      if (a.field === b.field) return byId(a.item, b.item)
      return a.field === null ? 1 : -1
    }
    const order = typeof a.field === 'string' && typeof b.field === 'string'
      ? names.compare(a.field, b.field) : a.field < b.field ? -1 : a.field > b.field ? 1 : 0
    return order * multiplier || byId(a.item, b.item)
  }).map(entry => entry.item)
}

export function filterSortPaginateLists(
  rawLists: SupabaseListWithJoins[] | undefined,
  opts: {
    criteria: AdvancedSearchCriteria;
    quickFilter?: 'all' | 'last_7_days' | 'used_in_campaign';
    searchQuery?: string;
    sortBy?: { column: string; direction: 'asc' | 'desc' };
    page?: number;
    pageSize?: number;
    seed?: string;
  }
): { items: UIMailingList[]; total: number } {
  const { criteria, quickFilter = 'all' } = opts
  if (criteria && filterProblem(criteria)) return { items: [], total: 0 }
  const query = (opts.searchQuery ?? '').trim().normalize('NFC').toLowerCase()
  const recent = quickFilter === 'last_7_days' ? creationWindow('last-7-days', new Date()) : null
  let filtered = (rawLists ?? []).filter(list => {
    if (recent) {
      const time = listTime(list.created_at)
      if (time === null || time < recent.start || time >= recent.end) return false
    }
    if (quickFilter === 'used_in_campaign' && !list.campaigns?.length) return false
    if (query && !list.name.normalize('NFC').toLowerCase().includes(query)) return false
    return !criteria || applyAdvancedBooleanFilters(list, criteria)
  })

  // Select whole lists before display sorting and paging. IDs make ties and
  // seeded samples independent of the order in which pages were received.
  const limit = criteria?.recordCountFilter
  if (limit?.type === 'top') {
    filtered.sort((a, b) => (b.record_count ?? 0) - (a.record_count ?? 0) || byId(a, b))
    filtered = filtered.slice(0, limit.count)
  } else if (limit?.type === 'random') {
    filtered = seededSample(filtered.sort(byId), limit.count ?? 0, opts.seed ?? 'yls.lists.sample.v1')
  }
  const sorted = sortLists(mapSupabaseListsToUI(filtered), opts.sortBy ?? {
    column: limit?.type === 'top' ? 'recordCount' : 'createdAt', direction: 'desc',
  })
  const page = Math.max(1, opts.page ?? 1)
  const pageSize = Math.max(1, opts.pageSize ?? 10)
  const start = (page - 1) * pageSize
  return { items: sorted.slice(start, start + pageSize), total: sorted.length }
}

// Re-export types and utilities for external use
export type {
  UIMailingList,
  UICampaign,
  UITag,
  AdvancedSearchCriteria,
  MailingHistoryFilter,
  RecordCountFilter,
} from './types';

export { mapSupabaseListToUI, mapSupabaseListsToUI } from './mappers';
