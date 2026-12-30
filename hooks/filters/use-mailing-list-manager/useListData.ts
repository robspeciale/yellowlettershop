'use client'

import { useState } from 'react'
import { useLists } from '@/hooks/use-lists'
import { useTags } from '@/hooks/use-tags'

export type View = { kind: 'lists' } | { kind: 'all' } | { kind: 'selected'; id: string }

export function useListData() {
  const lists = useLists()
  const tags = useTags(lists.lists)
  const [view, open] = useState<View>({ kind: 'lists' })
  const selected = view.kind === 'selected' ? lists.lists.find(list => list.id === view.id) : null
  const missing = view.kind === 'selected' && !selected

  return {
    lists: lists.lists,
    tags,
    tagsVerified: lists.lists.every(row => row.tagsVerified),
    refreshLists: lists.mutate,
    loading: lists.isLoading,
    failed: Boolean(lists.error || missing),
    selectedList: selected ?? null,
    view, open,
  }
}

export type ListDirectory = ReturnType<typeof useListData>
