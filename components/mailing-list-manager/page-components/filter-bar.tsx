'use client'

import { useState } from 'react'
import { SlidersHorizontal, Tag, X } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { FilterChoices } from './advanced-search/MailingListSection'
import { selectClass } from './advanced-search/CollapsibleSection'
import { FilterDropdown } from './filter-dropdown'
import { SortByDropdown } from './sort-by-dropdown'
import type { ListManager } from '@/hooks/filters/use-mailing-list-manager/useMailingListManager'

export function FilterBar({ filters, tags, tagsVerified }: Pick<ListManager, 'filters' | 'tags' | 'tagsVerified'>) {
  const [quick, setQuick] = useState(false)
  const { advancedSearchOpen, advancedSearchCriteria: criteria, filterState: { dateRange } } = filters
  const chosen = criteria.tagFilter
  const tagCount = chosen.tags.length
  const open = quick && !advancedSearchOpen && tagsVerified
  const advancedCount = criteria.columnFilters.length + (criteria.listFilter?.length ?? 0) +
    Number(!!criteria.mailingHistoryFilter) + Number(!!criteria.recordCountFilter)
  return (
    <div className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid min-w-0 flex-auto gap-1 text-sm font-medium sm:max-w-sm">
          Search lists by name
          <Input value={filters.searchQuery} onChange={event => filters.setSearchQuery(event.target.value)}
            placeholder="Enter a list name" />
        </label>
        <FilterDropdown dateRange={dateRange} onChange={value => filters.handleFilter('dateRange', value)} />
        <SortByDropdown sortBy={filters.sortBy} onSortChange={filters.handleSort} />
        {tagsVerified && !advancedSearchOpen && (tags.length > 0 || tagCount > 0) && (
          <Button type="button" variant="outline" aria-expanded={open} onClick={() => setQuick(!quick)}>
            <Tag aria-hidden className="mr-2 h-4 w-4" />
            {tagCount ? 'Tags (' + tagCount + ', ' + chosen.matchType + ')' : 'Tags'}
          </Button>
        )}
        <Button type="button" variant={advancedSearchOpen ? 'secondary' : 'outline'} aria-expanded={advancedSearchOpen}
          onClick={() => { setQuick(false); filters.toggleAdvancedSearch() }}>
          <SlidersHorizontal aria-hidden className="mr-2 h-4 w-4" />
          Advanced Search{advancedCount ? ' (' + advancedCount + ')' : ''}
        </Button>
        {filters.hasActiveFilters && (
          <Button type="button" variant="ghost" onClick={filters.clearFilters}>
            <X aria-hidden className="mr-2 h-4 w-4" /> Clear filters
          </Button>
        )}
      </div>
      {open && (
        <div className="max-w-md space-y-2 rounded-md border p-3">
          <label className="flex flex-wrap items-center gap-2 text-sm font-medium">
            Match personal tags
            <select className={selectClass} value={chosen.matchType}
              onChange={event => filters.setAdvancedSearchCriteria({
                ...criteria, tagFilter: { ...chosen, matchType: event.target.value === 'all' ? 'all' : 'any' },
              })}>
              <option value="any">Any selected tag</option>
              <option value="all">All selected tags</option>
            </select>
          </label>
          <FilterChoices kind="Tag" options={tags} selected={chosen.tags}
            onChange={ids => filters.handleFilter('tags', ids)} />
        </div>
      )}
      {dateRange !== 'all-time' && (
        <p className="text-sm text-muted-foreground">Dates use your local time. Day ranges include today.</p>
      )}
      {advancedCount > 0 && !advancedSearchOpen && (
        <p className="text-sm text-muted-foreground">
          Advanced filters are active. Reopen Advanced Search to review the conditions and limits.
        </p>
      )}
    </div>
  )
}
