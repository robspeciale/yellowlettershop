import type { ListCriteria, CreateMailingListPayload } from '@/lib/supabase/mailing-lists'
import type { MailingList, MailingListRecord } from '@/types/supabase'
import { sourcingMessage } from '@/lib/list-builder/unavailable'
import { validationUnavailable } from '@/lib/jobs/deferred-jobs'

// Older clients must stop before creating an empty parent, loading private
// rows, requesting a supplier count or starting validation outside an order.
// Keep the old result shapes where they include an explicit failure signal.
export const createListFromAccuZIPCriteria: (
  name: string,
  criteria: ListCriteria,
  options?: {
    sampleSize?: number
    deduplicationField?: string
    description?: string
    fetchLimit?: number
  },
  deps?: {
    createMailingList?: (list: CreateMailingListPayload) => Promise<MailingList>
    bulkImportRecords?: (listId: string, records: Partial<MailingListRecord>[],
      deduplicationField?: string) => Promise<{ success: number; failed: number; duplicates: number }>
  }
) => Promise<{ listId: string; recordCount: number; estimatedTotal: number; success: boolean; error?: string }> = async () => {
  return { success: false, error: sourcingMessage, listId: '', recordCount: 0, estimatedTotal: 0 }
}

export const fetchMoreRecordsForList: (
  listId: string,
  criteria: ListCriteria,
  options?: { limit?: number; offset?: number; deduplicationField?: string }
) => Promise<{ imported: number; duplicates: number; failed: number; hasMore: boolean }> = async () => {
  throw new Error(sourcingMessage)
}

export const previewRecordsFromCriteria: (
  criteria: ListCriteria,
  limit?: number,
) => Promise<{ records: Partial<MailingListRecord>[]; estimatedTotal: number; success: boolean; error?: string }> = async () => {
  return { success: false, error: sourcingMessage, records: [], estimatedTotal: 0 }
}

export const validateListRecords: (
  listId: string,
  validationType?: 'address' | 'phone' | 'email',
  options?: { updateInvalid?: boolean; createBackup?: boolean }
) => Promise<{ validated: number; valid: number; invalid: number; updated: number }> = async () => {
  throw new Error(validationUnavailable.error)
}
