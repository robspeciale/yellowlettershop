'use client'

import { useMemo } from 'react'
import type { DirectoryList } from '@/lib/mailing-lists/manager-rows'

export function useTags(lists: DirectoryList[]) {
  return useMemo(() => {
    const options = new Map<string, { id: string; name: string }>()
    for (const list of lists) {
      if (!list.tagsVerified) return []
      for (const { tag } of list.tags) options.set(tag.id, tag)
    }
    return Array.from(options.values()).sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
  }, [lists])
}
