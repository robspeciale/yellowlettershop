'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { AdvancedSearchCriteria } from '@/lib/mailing-lists-utils/types'
import { filterSortPaginateLists } from '@/lib/mailing-lists-utils'
import { filterProblem } from '@/lib/mailing-lists-utils/filters'
import { creationWindow, listTime, type DateRangeFilter } from '@/lib/mailing-lists-utils/dates'
import type { DirectoryList } from '@/lib/mailing-lists/manager-rows'
export type { DateRangeFilter }

export interface FilterState {
  dateRange: DateRangeFilter
  tags: string[]
}

const emptyCriteria = (): AdvancedSearchCriteria => ({
  columnFilters: [], tagFilter: { tags: [], matchType: 'any' }, listFilter: null,
  mailingHistoryFilter: null, recordCountFilter: null, logicalOperator: 'AND',
})
const empty = { items: [], total: 0 }
const itemsPerPage = 20
type Sort = { column: string; direction: 'asc' | 'desc' }

function missingSelection(lists: DirectoryList[], criteria: AdvancedSearchCriteria) {
  const selected = criteria.listFilter
  if (selected?.length) {
    const ids = new Set(lists.map(list => list.id))
    if (selected.some(id => !ids.has(id))) return 'A selected list is unavailable. Clear that selection to continue.'
  }
  if (criteria.tagFilter.tags.length) {
    if (lists.some(row => !row.tagsVerified)) return 'Check the tags again or clear the tag selection to see results.'
    const ids = new Set(lists.flatMap(list => list.tags.map(link => link.tag.id)))
    if (criteria.tagFilter.tags.some(id => !ids.has(id))) {
      return 'A selected tag is unavailable. Clear that selection to continue.'
    }
  }
  return null
}

export function useListFilters(lists: DirectoryList[], records: boolean) {
  const [searchQuery, search] = useState('')
  const [period, setPeriod] = useState<{ range: DateRangeFilter }>({ range: 'all-time' })
  const dateRange = period.range
  const [criteria, select] = useState(emptyCriteria)
  const [sortBy, setSortBy] = useState<Sort>(
    records ? { column: 'createdAt', direction: 'desc' } : { column: 'name', direction: 'asc' },
  )
  const [advancedSearchOpen, setAdvancedSearchOpen] = useState(false)
  const [currentPage, setCurrentPage] = useState(1)
  const tags = criteria.tagFilter.tags
  const hasActiveFilters = Boolean(searchQuery || dateRange !== 'all-time' || tags.length ||
    criteria.columnFilters.length || criteria.mailingHistoryFilter || criteria.recordCountFilter || criteria.listFilter?.length)

  useEffect(() => {
    if (records || period.range === 'all-time') return
    const now = new Date()
    const nextDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
    // Renew the window at the next local midnight or on focus. New list
    // data also computes a fresh end time while the tab stays focused.
    const refresh = () => setPeriod(previous => ({ range: previous.range }))
    const timer = window.setTimeout(refresh, nextDay.getTime() - now.getTime() + 1)
    window.addEventListener('focus', refresh)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [records, period])

  const selection = useMemo(() => {
    if (records) return { lists: [], problem: null, undated: 0 }
    const problem = filterProblem(criteria) || missingSelection(lists, criteria)
    if (problem) return { lists: [], problem, undated: 0 }
    const window = creationWindow(period.range, new Date())
    let undated = 0
    const matches = window ? lists.filter(list => {
      const time = listTime(list.created_at)
      if (time === null) { undated++; return false }
      return time >= window.start && time < window.end
    }) : lists
    return { lists: matches, problem: null, undated }
  }, [records, lists, criteria, period])

  const result = useMemo(() => {
    if (records || selection.problem) return empty
    return filterSortPaginateLists(selection.lists, {
      criteria, searchQuery, sortBy, page: currentPage, pageSize: itemsPerPage,
    })
  }, [records, selection, criteria, searchQuery, sortBy, currentPage])

  useEffect(() => {
    // A refreshed directory can lose its last page while filters are active.
    if (!records && !selection.problem) {
      const last = Math.max(1, Math.ceil(result.total / itemsPerPage))
      if (currentPage > last) setCurrentPage(last)
    }
  }, [records, currentPage, selection.problem, result.total])

  const clearFilters = useCallback(() => {
    search('')
    setPeriod({ range: 'all-time' })
    select(emptyCriteria())
    setCurrentPage(1)
  }, [])
  const handleSort = useCallback((column: string, explicit?: Sort['direction']) => {
    setSortBy(prev => ({
      column, direction: explicit ?? (prev.column === column && prev.direction === 'asc' ? 'desc' : 'asc'),
    }))
    setCurrentPage(1)
  }, [])
  const handleFilter = useCallback((kind: keyof FilterState, value: FilterState[keyof FilterState]) => {
    if (kind === 'dateRange' && typeof value === 'string') {
      setPeriod({ range: value })
    }
    if (kind === 'tags' && Array.isArray(value)) {
      select(previous => ({ ...previous, tagFilter: { ...previous.tagFilter, tags: value } }))
    }
    setCurrentPage(1)
  }, [])

  return {
    searchQuery,
    setSearchQuery: (value: string) => { setCurrentPage(1); search(value) },
    sortBy, setSortBy, filterState: { dateRange, tags }, advancedSearchOpen, setAdvancedSearchOpen,
    advancedSearchCriteria: criteria,
    setAdvancedSearchCriteria: (value: AdvancedSearchCriteria) => { setCurrentPage(1); select(value) },
    currentPage, setCurrentPage, itemsPerPage,
    filteredAndSortedLists: result.items, totalLists: result.total, hasActiveFilters,
    problem: selection.problem, undated: selection.undated,
    handleFilter, handleFilterChange: handleFilter, handleSort, handleSortChange: handleSort,
    clearFilters, toggleAdvancedSearch: () => setAdvancedSearchOpen(open => !open),
  }
}
