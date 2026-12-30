'use client'

import { LayoutGrid, List, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { LibraryFile } from '@/lib/assets/library-contract'
import { fileLabels, initialFilter, type LibraryFilter } from '@/lib/assets/library-filter'

type Props = {
  files: LibraryFile[]
  filters: LibraryFilter
  change: (filters: LibraryFilter) => void
  grid: boolean
  setGrid: (next: boolean) => void
}

const control = 'h-10 min-w-0 rounded-md border border-input bg-background px-3 text-sm'
export function LibraryFilters({ files, filters, change, grid, setGrid }: Props) {
  const labels = fileLabels(files)
  const types = [...new Set(files.map(file => file.file_type))].sort()
  const filtered = filters.search || filters.type || filters.tags.length
  return (
    <section aria-label="File filters" className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-0 flex-1 basis-60">
          <Search className="absolute left-3 top-3 size-4 text-muted-foreground" aria-hidden />
          <Input aria-label="Search files" placeholder="Search names or tags" autoComplete="off" type="search"
            value={filters.search} className="pl-9" onChange={event => change({ ...filters, search: event.target.value })} />
        </label>
        <select aria-label="File type" value={filters.type} className={control}
          onChange={event => change({ ...filters, type: event.target.value })}>
          <option value="">All types</option>
          {types.map(type => <option key={type} value={type}>{type}</option>)}
        </select>
        <select aria-label="Sort files" value={filters.sort} className={control}
          onChange={event => change({ ...filters, sort: event.target.value as LibraryFilter['sort'] })}>
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
          <option value="name">File name</option>
          <option value="largest">Largest first</option>
        </select>
        <div role="group" aria-label="File layout" className="flex gap-1">
          <Button size="icon" variant={grid ? 'default' : 'outline'} aria-label="Grid view" aria-pressed={grid}
            onClick={() => setGrid(true)}><LayoutGrid className="size-4" aria-hidden /></Button>
          <Button size="icon" variant={!grid ? 'default' : 'outline'} aria-label="List view" aria-pressed={!grid}
            onClick={() => setGrid(false)}><List className="size-4" aria-hidden /></Button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {labels.length > 0 && (
          <select aria-label="Filter by tag" value="" className={control}
            onChange={event => {
              const tag = event.target.value
              if (tag) change({ ...filters, tags: [...filters.tags, tag] })
            }}>
            <option value="">Filter by tag</option>
            {labels.map(([key, name]) => (
              <option key={key} value={key} disabled={filters.tags.includes(key)}>{name}</option>
            ))}
          </select>
        )}
        {filters.tags.length > 1 && <span className="text-sm">Match all</span>}
        {filters.tags.map(key => {
          const name = labels.find(item => item[0] === key)?.[1] ?? key
          return <Button key={key} variant="outline" size="sm" aria-label={'Remove filter ' + name}
            className="h-auto min-h-9 max-w-full whitespace-normal py-1 [overflow-wrap:anywhere]"
            onClick={() => change({ ...filters, tags: filters.tags.filter(k => k !== key) })}>
            {name} ×
          </Button>
        })}
        {!!filtered && <Button size="sm" variant="ghost" onClick={() => change(initialFilter)}>Clear filters</Button>}
      </div>
    </section>
  )
}
