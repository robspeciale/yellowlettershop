'use client'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Columns, Plus, Trash } from 'lucide-react'
import { CollapsibleSection, selectClass } from './CollapsibleSection'
import type { ColumnFiltersSectionProps } from './types'

export function ColumnFiltersSection({
  columnFilters, onChange, isExpanded, onToggle,
}: ColumnFiltersSectionProps) {
  function add() {
    // Criteria outlive this panel. Reopening it must not reuse an existing row ID.
    const ids = new Set(columnFilters.map(row => row.id))
    let id = 1
    while (ids.has(id)) id++
    onChange([...columnFilters, { id, column: 'name', operator: 'contains', value: '' }])
  }

  function update(id: number, field: 'operator' | 'value', value: string) {
    onChange(columnFilters.map(row => row.id === id ? { ...row, [field]: value } : row))
  }

  return (
    <CollapsibleSection title="List names" icon={Columns} isOpen={isExpanded}
      onToggle={onToggle} badge={columnFilters.length}>
      {columnFilters.map((row, index) => (
        <div key={row.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2 sm:grid-cols-[11rem_minmax(0,1fr)_auto]">
          {row.column === 'name' ? (
            <>
              <label className="col-span-2 grid min-w-0 gap-1 text-sm font-medium sm:col-span-1">
                Name operator {index + 1}
                <select className={selectClass} value={row.operator}
                  onChange={event => update(row.id, 'operator', event.target.value)}>
                  <option value="contains">Contains</option>
                  <option value="equals">Equals</option>
                  <option value="not_equals">Does not equal</option>
                </select>
              </label>
              <label className="grid min-w-0 gap-1 text-sm font-medium">
                List name {index + 1}
                <Input value={row.value} required aria-invalid={!row.value.trim()}
                  onChange={event => update(row.id, 'value', event.target.value)} />
              </label>
            </>
          ) : (
            <p className="text-sm sm:col-span-2">Remove this unsupported condition to filter by list name.</p>
          )}
          <Button type="button" variant="ghost" size="icon" aria-label={'Remove name filter ' + (index + 1)}
            onClick={() => onChange(columnFilters.filter(other => other.id !== row.id))}>
            <Trash aria-hidden className="h-4 w-4" />
          </Button>
        </div>
      ))}
      <Button type="button" onClick={add} variant="outline" size="sm">
        <Plus aria-hidden className="h-4 w-4" /> Add name filter
      </Button>
    </CollapsibleSection>
  )
}
