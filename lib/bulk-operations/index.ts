import { createSupabaseServerClient } from '@/lib/supabase/server'
import { cancelPending, report, reports } from './reports'
import { blockListChange } from '@/lib/mailing-lists/list-recovery'
import type { MailingListRecord } from '@/types/supabase'

// =================================================================================
// Bulk Operation Types
// =================================================================================

export type BulkOperationType = 
  | 'tag_assign' 
  | 'tag_remove' 
  | 'delete_records' 
  | 'update_fields' 
  | 'export_records'
  | 'deduplicate'
  | 'validate_addresses'
  | 'enrich_data'

export type BulkOperationStatus = 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled'

export interface BulkOperation {
  id: string
  user_id: string
  type: BulkOperationType
  target_count: number
  processed_count: number
  success_count: number
  error_count: number
  status: BulkOperationStatus
  progress_percentage: number
  started_at?: string
  completed_at?: string
  error_message?: string
  metadata: Record<string, unknown>
  created_at: string
}

export interface BulkOperationResult {
  operation_id: string
  success: boolean
  processed_count: number
  success_count: number
  error_count: number
  errors?: Array<{
    record_id: string
    error: string
  }>
  metadata?: Record<string, unknown>
}

// =================================================================================
// Batch Processing Configuration
// =================================================================================

export const BATCH_SIZES = {
  tag_assign: 1000,
  tag_remove: 1000,
  delete_records: 500,
  update_fields: 500,
  export_records: 2000,
  deduplicate: 100,
  validate_addresses: 200,
  enrich_data: 100
}

export const RATE_LIMITS = {
  operations_per_minute: 10,
  records_per_minute: 10000,
  concurrent_operations: 3
}

// =================================================================================
// Core Bulk Operations Service
// =================================================================================

export class BulkOperationsService {
  // Never record progress from the length of an input array. This older
  // service cannot verify individual recipient changes or recover a batch.
  readonly createBulkOperation: (
    userId: string, type: BulkOperationType, recordIds: string[], metadata?: Record<string, unknown>
  ) => Promise<BulkOperation> = blockListChange
  readonly updateOperationProgress: (
    operationId: string, processed: number, success: number, errors: number, status?: BulkOperationStatus
  ) => Promise<void> = blockListChange
  readonly bulkAssignTags: (userId: string, ids: string[], tags: string[]) => Promise<BulkOperationResult> = blockListChange
  readonly bulkRemoveTags: (userId: string, ids: string[], tags: string[]) => Promise<BulkOperationResult> = blockListChange
  readonly bulkDeleteRecords: (userId: string, ids: string[]) => Promise<BulkOperationResult> = blockListChange
  readonly bulkUpdateRecords: (
    userId: string, ids: string[], updates: Partial<MailingListRecord>,
  ) => Promise<BulkOperationResult> = blockListChange

  private async session(requested?: string) {
    const db = await createSupabaseServerClient()
    const { data, error } = await db.auth.getUser()
    if (error || !data.user || (requested !== undefined && data.user.id !== requested)) throw Error('Job unavailable')
    return { db, owner: data.user.id }
  }

  async getUserBulkOperations(userId: string, limit = 50, offset = 0) {
    return reports(await this.session(userId), { limit, offset })
  }

  async getOperation(operationId: string) {
    return report(await this.session(), operationId)
  }

  async cancelOperation(operationId: string, userId: string): Promise<void> {
    await cancelPending(await this.session(userId), operationId)
  }
}

// =================================================================================
// Rate Limiting and Queue Management
// =================================================================================

export class BulkOperationQueue {
  private static instance: BulkOperationQueue
  private operations = new Map<string, BulkOperation>()
  private userLimits = new Map<string, { operations: number; records: number; timestamp: number }>()

  static getInstance(): BulkOperationQueue {
    if (!BulkOperationQueue.instance) {
      BulkOperationQueue.instance = new BulkOperationQueue()
    }
    return BulkOperationQueue.instance
  }

  /**
   * Check if user can perform bulk operation
   */
  canPerformOperation(userId: string, recordCount: number): { allowed: boolean; reason?: string } {
    const now = Date.now()
    const userLimit = this.userLimits.get(userId)

    if (!userLimit || now - userLimit.timestamp > 60000) {
      // Reset limits every minute
      this.userLimits.set(userId, { operations: 0, records: 0, timestamp: now })
      return { allowed: true }
    }

    if (userLimit.operations >= RATE_LIMITS.operations_per_minute) {
      return { allowed: false, reason: `Operation limit exceeded: ${RATE_LIMITS.operations_per_minute}/minute` }
    }

    if (userLimit.records + recordCount > RATE_LIMITS.records_per_minute) {
      return { allowed: false, reason: `Record limit exceeded: ${RATE_LIMITS.records_per_minute}/minute` }
    }

    const activeOperations = Array.from(this.operations.values())
      .filter(op => op.user_id === userId && op.status === 'processing').length

    if (activeOperations >= RATE_LIMITS.concurrent_operations) {
      return { allowed: false, reason: `Too many concurrent operations: ${RATE_LIMITS.concurrent_operations} max` }
    }

    return { allowed: true }
  }

  /**
   * Track operation usage
   */
  trackOperation(userId: string, recordCount: number): void {
    const now = Date.now()
    const userLimit = this.userLimits.get(userId) || { operations: 0, records: 0, timestamp: now }
    
    this.userLimits.set(userId, {
      operations: userLimit.operations + 1,
      records: userLimit.records + recordCount,
      timestamp: userLimit.timestamp
    })
  }
}

// Export singleton instance
export const bulkOperationsService = new BulkOperationsService()
export const bulkOperationQueue = BulkOperationQueue.getInstance()