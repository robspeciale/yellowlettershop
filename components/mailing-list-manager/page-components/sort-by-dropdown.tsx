'use client'

import { selectClass } from './advanced-search/CollapsibleSection'

type Direction = 'asc' | 'desc'
type Sort = { column: string; direction: Direction }

const options = [
  ['name', 'Name, A to Z', 'Name, Z to A'],
  ['recordCount', 'Fewest records first', 'Most records first'],
  ['createdAt', 'Oldest created first', 'Newest created first'],
  ['modifiedDate', 'Oldest change first', 'Latest change first'],
  ['id', 'List ID, ascending', 'List ID, descending'],
] as const

export function SortByDropdown({ sortBy, onSortChange }: {
  sortBy: Sort
  onSortChange: (column: string, direction: Direction) => void
}) {
  return (
    <label className="grid min-w-0 gap-1 text-sm font-medium">
      Sort lists
      <select className={selectClass} value={sortBy.column + '-' + sortBy.direction}
        onChange={event => {
          const [column, direction] = event.target.value.split('-')
          if (options.some(([key]) => key === column) && (direction === 'asc' || direction === 'desc')) {
            onSortChange(column, direction)
          }
        }}>
        {options.flatMap(([column, up, down]) => [
          <option key={column + '-asc'} value={column + '-asc'}>{up}</option>,
          <option key={column + '-desc'} value={column + '-desc'}>{down}</option>,
        ])}
      </select>
    </label>
  )
}
