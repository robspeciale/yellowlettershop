import type { ListBuilderCriteria, MailingList } from '@/types/supabase'
import { sourcingMessage, rejectSourcing } from './unavailable'

export interface ListBuilderRequest {
  name: string
  description?: string
  criteria: ListBuilderCriteria
  maxRecords?: number
  validateAddresses?: boolean
}

export interface ListBuilderResult {
  success: boolean
  mailingList?: MailingList
  recordCount: number
  estimatedCost?: number
  error?: string
}

export interface ListBuilderEstimate {
  estimatedCount: number
  estimatedCost: number
  isValid: boolean
  errors: string[]
}

export interface ListBuilderUsageStats {
  totalListsBuilt: number
  totalRecordsGenerated: number
  totalCost: number
  averageListSize: number
}

// These legacy operations cannot verify supplier rights, prices or list
// contents. Keep the entry points safe even if an old caller imports them.
// Zero here means no records were created, never a supplier estimate.
export class ListBuilderService {
  readonly estimateListBuild: (criteria: ListBuilderCriteria) => Promise<ListBuilderEstimate> = rejectSourcing
  readonly getUsageStats: (userId?: string) => Promise<ListBuilderUsageStats> = rejectSourcing
  readonly buildList: (request: ListBuilderRequest) => Promise<ListBuilderResult> = async () => ({
    success: false, recordCount: 0, error: sourcingMessage,
  })
}
