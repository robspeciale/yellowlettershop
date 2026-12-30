import type { ListCriteria } from '@/types/list-builder'
import { sourcingMessage } from '@/lib/list-builder/unavailable'
import type { MailingListRecord } from '@/types/supabase'

export const fetchRecords: (
  criteria: ListCriteria,
  limit?: number,
  offset?: number,
) => Promise<{ records: Partial<MailingListRecord>[]; totalCount: number; hasMore: boolean }> = async () => {
  throw new Error(sourcingMessage)
}
