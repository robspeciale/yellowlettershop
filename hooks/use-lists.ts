'use client'

import { readDirectory } from '@/lib/mailing-lists/manager-rows'
import { useListCollection } from './use-list-collection'

export function useLists() {
  const { rows, ...state } = useListCollection(readDirectory)
  return { lists: rows, ...state }
}
