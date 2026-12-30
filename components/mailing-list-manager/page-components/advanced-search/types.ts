import type {
  AdvancedSearchCriteria,
  ColumnFilter,
  MailingHistoryFilter,
  RecordCountFilter,
  TagFilter,
} from '@/types/advanced-search'

export type { AdvancedSearchCriteria, ColumnFilter, MailingHistoryFilter, RecordCountFilter, TagFilter }

export interface AdvancedSearchProps {
  criteria: AdvancedSearchCriteria
  onCriteriaChange: (criteria: AdvancedSearchCriteria) => void
  availableTags: { id: string; name: string }[]
  tagsVerified?: boolean
  availableLists?: { id: string; name: string; record_count?: number | null }[]
  isOpen?: boolean
  onClose?: () => void
}

interface Section {
  isExpanded: boolean
  onToggle: () => void
}

export interface CollapsibleSectionProps {
  title: string
  icon: React.ComponentType<{ className?: string }>
  isOpen: boolean
  onToggle: () => void
  badge?: number
  children: React.ReactNode
}

export interface ColumnFiltersSectionProps extends Section {
  columnFilters: ColumnFilter[]
  onChange: (criteria: ColumnFilter[]) => void
}

export interface MailingListSectionProps extends Section {
  selectedLists: string[] | null
  availableLists: NonNullable<AdvancedSearchProps['availableLists']>
  onListsChange: (listIds: string[]) => void
}

export interface TagFiltersSectionProps extends Section {
  tagFilter: TagFilter
  availableTags: AdvancedSearchProps['availableTags']
  onChange: (filter: TagFilter) => void
}

export interface MailingHistorySectionProps {
  mailingHistoryFilter: MailingHistoryFilter | null
  onTypeChange: (value: 'none') => void
}

export interface RecordCountSectionProps extends Section {
  recordCountFilter: RecordCountFilter | null
  onChange: (filter: RecordCountFilter | null) => void
}
