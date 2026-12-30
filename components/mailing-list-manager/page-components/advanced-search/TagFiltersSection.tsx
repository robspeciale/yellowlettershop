'use client'

import { Tag } from 'lucide-react'
import { CollapsibleSection, selectClass } from './CollapsibleSection'
import { FilterChoices } from './MailingListSection'
import type { TagFiltersSectionProps } from './types'

export function TagFiltersSection({
  tagFilter, availableTags, onChange, isExpanded, onToggle,
}: TagFiltersSectionProps) {
  return (
    <CollapsibleSection title="Personal tags" icon={Tag} isOpen={isExpanded}
      onToggle={onToggle} badge={tagFilter.tags.length}>
      <label className="flex flex-wrap items-center gap-2 text-sm font-medium">
        Tag match
        <select className={selectClass} value={tagFilter.matchType}
          onChange={event => onChange({ ...tagFilter, matchType: event.target.value === 'all' ? 'all' : 'any' })}>
          <option value="any">Any selected tag</option>
          <option value="all">All selected tags</option>
        </select>
      </label>
      <FilterChoices kind="Tag" options={availableTags} selected={tagFilter.tags}
        onChange={tags => onChange({ ...tagFilter, tags })} />
    </CollapsibleSection>
  )
}
