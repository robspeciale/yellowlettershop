import { blockListChange } from '@/lib/mailing-lists/list-recovery'
import type {
  MailingList,
  MailingListRecord,
  InsertMailingList,
  UpdateMailingList
} from '@/types/supabase'

// Preserve the public signatures while these older writes cannot prove an
// atomic recipient change, accurate count, retained exclusions or recovery.
export const createMailingListWithHistory: (
  listData: InsertMailingList,
  description?: string
) => Promise<MailingList> = blockListChange

export const updateMailingListWithHistory: (
  id: string,
  updates: UpdateMailingList,
  description?: string
) => Promise<MailingList> = blockListChange

export const deleteMailingListWithHistory: (
  id: string,
  description?: string
) => Promise<void> = blockListChange

export const importRecordsWithHistory: (
  mailingListId: string,
  records: Omit<MailingListRecord, 'id' | 'created_at' | 'updated_at'>[],
  description?: string
) => Promise<MailingListRecord[]> = blockListChange

export const deduplicateRecordsWithHistory: (
  mailingListId: string,
  duplicateIds: string[],
  description?: string
) => Promise<void> = blockListChange

export const updateRecordWithHistory: (
  recordId: string,
  updates: Partial<MailingListRecord>,
  description?: string
) => Promise<MailingListRecord> = blockListChange

export const mergeMailingListsWithHistory: (
  sourceListId: string,
  targetListId: string,
  description?: string
) => Promise<void> = blockListChange
