'use client'

import { useState } from 'react'
import { Filter, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { selectClass } from './CollapsibleSection'
import { ColumnFiltersSection } from './ColumnFiltersSection'
import { MailingListSection } from './MailingListSection'
import { TagFiltersSection } from './TagFiltersSection'
import { MailingHistorySection } from './MailingHistorySection'
import { RecordCountSection } from './RecordCountSection'
import { useAdvancedSearchState } from './useAdvancedSearchState'
import type { AdvancedSearchProps } from './types'

export function AdvancedSearch({
  criteria, onCriteriaChange, availableTags, tagsVerified = true, availableLists = [], isOpen = true, onClose,
}: AdvancedSearchProps) {
  const section = useAdvancedSearchState()
  const [choiceVersion, resetChoices] = useState(0)
  if (!isOpen || !criteria) return null

  function clear() {
    resetChoices(version => version + 1)
    onCriteriaChange({
      columnFilters: [], listFilter: null, logicalOperator: 'AND',
      tagFilter: { tags: [], matchType: 'any' }, mailingHistoryFilter: null, recordCountFilter: null,
    })
  }

  return (
    <section aria-label="Advanced list search" className="min-w-0 space-y-4 text-sm">
      <div className="space-y-3 border-b pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-lg font-semibold">
            <Filter aria-hidden className="h-4 w-4" /> Advanced search
          </h3>
          <div className="flex flex-wrap items-center gap-1">
            <Button type="button" variant="outline" size="sm" onClick={clear}>Clear advanced filters</Button>
            {onClose && (
              <Button type="button" variant="ghost" size="icon" aria-label="Close advanced search" onClick={onClose}>
                <X aria-hidden className="h-4 w-4" />
              </Button>
            )}
          </div>
        </div>
        <p className="text-muted-foreground">
          Results update immediately. The search box and quick date filter always narrow the results.
          Combine active name, list, tag and size conditions below. List limits apply last.
        </p>
        <label className="flex flex-wrap items-center gap-2 font-medium">
          Match conditions
          <select className={selectClass} value={criteria.logicalOperator}
            onChange={event => onCriteriaChange({ ...criteria, logicalOperator: event.target.value === 'OR' ? 'OR' : 'AND' })}>
            <option value="AND">AND · All conditions</option>
            <option value="OR">OR · Any condition</option>
          </select>
        </label>
      </div>
      <ColumnFiltersSection {...section('columnFilters')} columnFilters={criteria.columnFilters}
        onChange={columnFilters => onCriteriaChange({ ...criteria, columnFilters })} />
      <div key={choiceVersion} className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <MailingListSection {...section('mailingLists')} selectedLists={criteria.listFilter} availableLists={availableLists}
          onListsChange={ids => onCriteriaChange({ ...criteria, listFilter: ids.length ? ids : null })} />
        {tagsVerified ? (
          <TagFiltersSection {...section('tagFilters')} tagFilter={criteria.tagFilter} availableTags={availableTags}
            onChange={tagFilter => onCriteriaChange({ ...criteria, tagFilter })} />
        ) : (
          <p role="status" className="text-muted-foreground">
            Personal tag filters are unavailable. We could not verify the tags linked to your lists.
          </p>
        )}
      </div>
      <RecordCountSection {...section('recordCount')} recordCountFilter={criteria.recordCountFilter}
        onChange={recordCountFilter => onCriteriaChange({ ...criteria, recordCountFilter })} />
      <MailingHistorySection mailingHistoryFilter={criteria.mailingHistoryFilter}
        onTypeChange={() => onCriteriaChange({ ...criteria, mailingHistoryFilter: null })} />
    </section>
  )
}
