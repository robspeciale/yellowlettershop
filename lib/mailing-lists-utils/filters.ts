import type { AdvancedSearchCriteria, SupabaseListWithJoins } from './types'

const operators = new Set(['contains', 'equals', 'not_equals'])
const normalized = (value: string) => value.trim().normalize('NFC').toLowerCase()

// An invalid condition must never broaden an OR search. Even an old
// never-mailed condition requires printer evidence that lists cannot provide.
export function filterProblem(criteria: AdvancedSearchCriteria): string | null {
  if (criteria.mailingHistoryFilter) return 'Remove the unavailable mailing history filter to see lists.'
  if (!['AND', 'OR'].includes(criteria.logicalOperator)) return 'Choose how the conditions should match.'
  if (criteria.columnFilters.some(item => item.column !== 'name' || !operators.has(item.operator) ||
      !item.value.trim())) return 'Complete or remove each list name filter.'
  if (criteria.tagFilter?.tags.length && !['any', 'all'].includes(criteria.tagFilter.matchType)) {
    return 'Choose how the tags should match.'
  }
  const limit = criteria.recordCountFilter
  if (!limit) return null
  if (limit.type === 'range') {
    const [lower, upper] = limit.range ?? [NaN, NaN]
    if (!Number.isSafeInteger(lower) || !Number.isSafeInteger(upper) || lower < 0 || upper < lower) {
      return 'Use whole record counts from zero up. The maximum must be at least the minimum.'
    }
    return null
  }
  if ((limit.type !== 'top' && limit.type !== 'random') || !Number.isSafeInteger(limit.count) ||
      (limit.count ?? 0) < 1) return 'Enter a whole number of lists greater than zero.'
  return null
}

function tagIds(list: SupabaseListWithJoins) {
  const result = new Set<string>()
  for (const value of list.tags ?? []) {
    const tag = 'tag' in value ? value.tag : value
    if (tag && typeof tag === 'object' && 'id' in tag && typeof tag.id === 'string') result.add(tag.id)
  }
  return result
}

export function applyAdvancedBooleanFilters(
  list: SupabaseListWithJoins, criteria: AdvancedSearchCriteria,
): boolean {
  if (filterProblem(criteria)) return false

  const { columnFilters, tagFilter, listFilter, recordCountFilter, logicalOperator } = criteria
  const tests = columnFilters.map(filter => {
    const name = normalized(list.name)
    const query = normalized(filter.value)
    if (filter.operator === 'contains') return name.includes(query)
    return filter.operator === 'equals' ? name === query : name !== query
  })
  if (tagFilter?.tags.length) {
    const ids = tagIds(list)
    const contains = (id: string) => ids.has(id)
    tests.push(tagFilter.matchType === 'any' ? tagFilter.tags.some(contains) : tagFilter.tags.every(contains))
  }
  if (listFilter?.length) tests.push(listFilter.includes(list.id))
  if (recordCountFilter?.type === 'range' && recordCountFilter.range) {
    const count = list.record_count
    const [lower, upper] = recordCountFilter.range
    tests.push(count !== null && Number.isSafeInteger(count) && lower <= count && count <= upper)
  }
  return !tests.length || (logicalOperator === 'AND' ? tests.every(Boolean) : tests.some(Boolean))
}
