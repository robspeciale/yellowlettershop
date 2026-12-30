'use client'

import { mapSupabaseRecords } from '@/lib/mappers/mailingListRecords'
import type { ListDirectory } from './useListData'
import { useListFilters } from './useListFilters'
import { useRecordPage } from './useRecordPage'

export function useMailingListManager(directory: ListDirectory) {
  const records = directory.view.kind !== 'lists'
  const filters = useListFilters(directory.lists, records)
  const { currentPage, itemsPerPage, sortBy } = filters
  const page = useRecordPage(directory, currentPage, itemsPerPage, sortBy)
  const table = records
    ? { viewMode: 'records' as const, visible: mapSupabaseRecords(page.records) }
    : { viewMode: 'lists' as const, visible: filters.filteredAndSortedLists }
  const total = records ? page.totalRecords : filters.totalLists
  const totalPages = Math.max(1, Math.ceil(total / itemsPerPage))

  return {
    ...directory, ...page, filters, totalPages, total, ...table,
  }
}

export type ListManager = ReturnType<typeof useMailingListManager>
