'use client'

import type { DateRangeFilter } from '@/hooks/filters/use-mailing-list-manager/useListFilters'
import { selectClass } from './advanced-search/CollapsibleSection'

const periods: Record<DateRangeFilter, string> = {
  'all-time': 'All dates',
  today: 'Today',
  'last-7-days': 'Last 7 days',
  'last-30-days': 'Last 30 days',
  'last-90-days': 'Last 90 days',
  'this-month': 'This month',
  'last-month': 'Last month',
  'this-year': 'This year',
}

export function FilterDropdown({ dateRange, onChange }: {
  dateRange: DateRangeFilter
  onChange: (value: DateRangeFilter) => void
}) {
  return (
    <label className="grid min-w-0 gap-1 text-sm font-medium">
      Date created
      <select className={selectClass} value={dateRange} onChange={event => {
        const value = event.target.value
        if (Object.hasOwn(periods, value)) onChange(value as DateRangeFilter)
      }}>
        {Object.entries(periods).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>
  )
}
