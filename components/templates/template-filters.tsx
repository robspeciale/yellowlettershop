"use client"

import { Label } from "@/components/ui/label"
import type { Template } from "@/data/templates-data"

export type SortOption = "alphabetical" | "reverse"
export type FilterOption = "all" | Template["type"]

interface TemplateFiltersProps {
  sortBy: SortOption
  filterBy: FilterOption
  types: Template["type"][]
  onSortChange: (sort: SortOption) => void
  onFilterChange: (filter: FilterOption) => void
}

const controlStyle = "h-10 w-full rounded-md border border-input bg-background px-3 text-base focus-visible:ring-2 focus-visible:ring-ring sm:w-40 sm:text-sm"
const names = { letter: "Letters", postcard: "Postcards", envelope: "Envelopes" }

export function TemplateFilters({ sortBy, filterBy, types, onSortChange, onFilterChange }: TemplateFiltersProps) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="grid gap-2">
        <Label htmlFor="sort-select">Sort by</Label>
        <select className={controlStyle} id="sort-select" value={sortBy}
          onChange={e => onSortChange(e.currentTarget.value as SortOption)}>
          <option value="alphabetical">Name A to Z</option>
          <option value="reverse">Name Z to A</option>
        </select>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="filter-select">Mail type</Label>
        <select className={controlStyle} id="filter-select" value={filterBy}
          onChange={e => onFilterChange(e.currentTarget.value as FilterOption)}>
          <option value="all">All types</option>
          {types.map(type => <option key={type} value={type}>{names[type]}</option>)}
        </select>
      </div>
    </div>
  )
}
