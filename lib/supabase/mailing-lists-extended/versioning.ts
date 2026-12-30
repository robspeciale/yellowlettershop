import { blockListChange } from '@/lib/mailing-lists/list-recovery'

// These entry points saved only the list header. A valid recovery must cover
// every recipient and retain later exclusions before a change can be offered.
export const createListVersion: (
  listId: string, 
  changeDescription?: string
) => Promise<void> = blockListChange

export const restoreListVersion: (
  listId: string, 
  versionNumber: number
) => Promise<void> = blockListChange
