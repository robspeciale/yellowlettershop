'use client'

import { useId } from 'react'
import { Hash } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { CollapsibleSection, selectClass } from './CollapsibleSection'
import type { RecordCountSectionProps } from './types'

export function RecordCountSection({
  recordCountFilter: filter, onChange, isExpanded, onToggle,
}: RecordCountSectionProps) {
  const help = useId()
  const [minimum, maximum] = filter?.range ?? [NaN, NaN]
  const range = filter?.type === 'range'
  const first = range ? 0 : 1

  function choose(value: string) {
    if (value === 'none') onChange(null)
    if (value === 'range') onChange({ type: 'range', range: [NaN, NaN] })
    if (value === 'top' || value === 'random') onChange({ type: value, count: filter?.count ?? NaN })
  }

  function numberField(label: string, value: number, update: (next: number) => void) {
    const invalid = !Number.isSafeInteger(value) || value < first || (range && minimum > maximum)
    return (
      <label className="grid min-w-0 gap-1 text-sm font-medium">
        {label}
        <Input type="number" min={first} step={1} inputMode="numeric" required
          aria-describedby={help} aria-invalid={invalid}
          value={Number.isFinite(value) ? value : ''}
          onChange={event => update(event.currentTarget.valueAsNumber)} />
      </label>
    )
  }

  return (
    <CollapsibleSection title="List size and limits" icon={Hash} isOpen={isExpanded}
      onToggle={onToggle} badge={filter ? 1 : undefined}>
      <select className={selectClass + ' w-full sm:w-auto'} aria-label="List size and limits"
        value={filter?.type ?? 'none'} onChange={event => choose(event.target.value)}>
        <option value="none">No size filter or limit</option>
        <option value="range">Records per list</option>
        <option value="top">Top lists by record count</option>
        <option value="random">Repeatable sample of lists</option>
      </select>
      {filter && (
        <>
          <p id={help} className="text-sm text-muted-foreground">
            {range ? 'Enter whole record counts starting at zero. Both endpoints are included. The minimum cannot exceed the maximum.'
              : filter.type === 'top' ? 'Enter a whole number of lists, at least one. The largest matching lists are selected before sorting.'
              : 'Enter a whole number of lists, at least one. The same matching lists give the same sample.'}
          </p>
          {range ? (
            <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              {numberField('Minimum records', minimum, next => onChange({ type: 'range', range: [next, maximum] }))}
              {numberField('Maximum records', maximum, next => onChange({ type: 'range', range: [minimum, next] }))}
            </div>
          ) : numberField('Number of lists', filter.count ?? NaN, count => onChange({ type: filter.type, count }))}
        </>
      )}
    </CollapsibleSection>
  )
}
