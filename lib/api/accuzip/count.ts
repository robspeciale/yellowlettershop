import type { ListCriteria } from '@/types/list-builder'
import { sourcingMessage } from '@/lib/list-builder/unavailable'

// This numeric contract cannot express unavailable. Never substitute a guess.
export const estimateRecordCount: (criteria: ListCriteria) => Promise<number> = async () => {
  throw new Error(sourcingMessage)
}
