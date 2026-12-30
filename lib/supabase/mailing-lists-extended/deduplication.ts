import { blockListChange } from '@/lib/mailing-lists/list-recovery'

// Matching a single field can group separate households or an excluded recipient.
// A prior metadata-only version cannot restore the original rows.
export const deduplicateList: (
  listId: string,
  field: 'address_line1' | 'full_name' | 'phone' | 'email' | 'external_id',
  options?: {
    matchingStrategy?: 'exact' | 'fuzzy'
    keepStrategy?: 'first' | 'last' | 'most_complete'
    createBackup?: boolean
  }
) => Promise<{ duplicatesFound: number; removed: number }> = blockListChange
