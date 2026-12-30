'use client'

import { useState } from 'react'
import { ListChecks } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { CollapsibleSection } from './CollapsibleSection'
import type { MailingListSectionProps } from './types'

interface Choices {
  kind: 'List' | 'Tag'
  options: MailingListSectionProps['availableLists']
  selected: string[]
  onChange: (ids: string[]) => void
}

const nameKey = (name: string) => name.trim().normalize('NFC').replace(/\s+/g, ' ').toLowerCase()

export function FilterChoices({ kind, options, selected, onChange }: Choices) {
  const [query, setQuery] = useState('')
  const plural = kind === 'List' ? 'lists' : 'tags'
  const checked = new Set(selected)
  const names = new Map<string, number>()
  const ids = new Set<string>()
  for (const option of options) {
    const name = nameKey(option.name)
    names.set(name, (names.get(name) ?? 0) + 1)
    ids.add(option.id)
  }
  const stale = selected.some(id => !ids.has(id))
  const searchable = options.length > 8
  const needle = searchable ? nameKey(query) : ''
  const visible = needle ? options.filter(item => nameKey(item.name).includes(needle)) : options

  return (
    <div className="min-w-0 space-y-2">
      {searchable && (
        <Input type="search" aria-label={'Find ' + plural} placeholder={'Find ' + plural}
          value={query} onChange={event => setQuery(event.target.value)} />
      )}
      {visible.length ? (
        <div role="group" aria-label={kind === 'List' ? 'Choose lists' : 'Choose personal tags'}
          className="max-h-44 space-y-1 overflow-y-auto rounded-md border bg-background p-1">
          {visible.map(item => {
            const name = item.name.trim() || 'Unnamed'
            const showId = !item.name.trim() || (names.get(nameKey(item.name)) ?? 0) > 1
            return (
              <label key={item.id} className="flex min-w-0 cursor-pointer items-start gap-2 rounded px-2 py-2 text-sm hover:bg-accent">
                <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 rounded border-input focus-visible:ring-2 focus-visible:ring-ring"
                  aria-label={kind + ' ' + name + (showId ? ' ' + item.id : '')}
                  value={item.id} checked={checked.has(item.id)}
                  onChange={event => onChange(event.target.checked
                    ? [...selected, item.id] : selected.filter(id => id !== item.id))} />
                <span className="min-w-0 flex-1 break-words">
                  {name}
                  {showId && <span className="block break-all text-xs text-muted-foreground">{item.id}</span>}
                </span>
                {kind === 'List' && item.record_count != null &&
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {item.record_count.toLocaleString()} {item.record_count === 1 ? 'record' : 'records'}
                  </span>}
              </label>
            )
          })}
        </div>
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          {needle ? 'No matching ' + plural + '.' : 'No ' + plural + ' available.'}
        </p>
      )}
      {stale && <p role="alert" className="text-sm">Some selected {plural} are unavailable. Clear this selection to continue.</p>}
      {selected.length > 0 && (
        <Button type="button" variant="ghost" size="sm" onClick={() => onChange([])}>
          {kind === 'List' ? 'Clear list selection' : 'Clear tag selection'}
        </Button>
      )}
    </div>
  )
}

export function MailingListSection({
  selectedLists, availableLists, onListsChange, isExpanded, onToggle,
}: MailingListSectionProps) {
  return (
    <CollapsibleSection title="Specific lists" icon={ListChecks} isOpen={isExpanded}
      onToggle={onToggle} badge={selectedLists?.length}>
      <p className="text-sm text-muted-foreground">Match any selected list.</p>
      <FilterChoices kind="List" options={availableLists} selected={selectedLists ?? []} onChange={onListsChange} />
    </CollapsibleSection>
  )
}
