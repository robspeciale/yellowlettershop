'use client'

import { useState } from 'react'

const initial = { columnFilters: true, mailingLists: true, tagFilters: true, recordCount: true }

export function useAdvancedSearchState() {
  const [expanded, setExpanded] = useState(initial)
  return (section: keyof typeof initial) => ({
    isExpanded: expanded[section],
    onToggle: () => setExpanded(previous => ({ ...previous, [section]: !previous[section] })),
  })
}
