import type { MailingListVersion, MailingListAuditLog } from '@/types/supabase'

import { blockListChange } from '@/lib/mailing-lists/list-recovery'
export { getListVersionHistory as getVersionHistory } from '@/lib/mailing-lists/verified-list-history'

export const createSnapshot: (
  mailingListId: string,
  snapshotType: 'manual' | 'auto_save' | 'before_dedup' | 'before_merge' | 'before_delete',
  metadata?: Record<string, unknown>
) => Promise<MailingListVersion> = blockListChange

export const restoreFromSnapshot: (
  mailingListId: string,
  versionId: string
) => Promise<void> = blockListChange

// The database writes full before/after rows through its existing trigger.
// A browser-provided log entry is not evidence of a saved change. Neither
// legacy viewer checked a current login before returning recipient details.
export const logAction: (
  mailingListId: string,
  actionType: 'create' | 'update' | 'delete' | 'dedup' | 'merge' | 'restore',
  beforeData?: Record<string, unknown>,
  afterData?: Record<string, unknown>,
  recordId?: string
) => Promise<MailingListAuditLog> = blockListChange

export const getAuditLog: (mailingListId: string, limit?: number) => Promise<MailingListAuditLog[]> = blockListChange
export const getRecordAuditLog: (recordId: string, limit?: number) => Promise<MailingListAuditLog[]> = blockListChange
