import { createClient } from '@/utils/supabase/client'
import { blockListChange } from '@/lib/mailing-lists/list-recovery'
import type { ListEdit, RecordEdit } from '@/lib/mailing-lists/list-edits'
export { updateMailingList, updateMailingListRecord } from '@/lib/mailing-lists/list-edits'
import { rejectStandaloneRows } from '@/lib/jobs/deferred-jobs'
import type {
  MailingList,
  MailingListRecord,
  Tag,
} from '@/types/supabase'

// Re-exporting ListCriteria for now, but this could be moved to a more specific file.
export type { ListCriteria } from '@/types/list-builder';

// Payload types for creating and updating records.
// These provide a clear API for the functions below.
export type CreateMailingListPayload = Pick<MailingList, 'name' | 'description'> & {
  source_criteria?: Record<string, unknown>
  source_type?: 'upload' | 'list_builder' | 'manual' | 'imported'
};
export type UpdateMailingListPayload = Omit<Partial<MailingList>, 'id' | 'created_by' | 'created_at' | 'user_id' | 'team_id'>;
export type CreateMailingListRecordPayload = Omit<Partial<MailingListRecord>, 'id' | 'created_at' | 'created_by' | 'modified_at' | 'modified_by'> & { mailing_list_id: string };
export type UpdateMailingListRecordPayload = Omit<Partial<MailingListRecord>, 'id' | 'created_at' | 'created_by' | 'mailing_list_id'>;

// =================================================================================
// Mailing List Functions
// =================================================================================

export async function getMailingLists(): Promise<MailingList[]> {
  const supabase = createClient()
  // Try to embed tags if relationships are defined; otherwise fall back gracefully.
  const { data, error } = await supabase
    .from('mailing_lists')
    .select(`
      *,
      tags:mailing_list_tags(tag:tags(*))
    `)
    .eq('is_active', true)
    .is('metadata->orderUploadStage', null)
    .order('created_at', { ascending: false })

  if (error) {
    const msg = String(error.message || error)
    const missingRel = msg.includes('relationship') && msg.includes('mailing_list_tags')
    if (missingRel) {
      const fallback = await supabase
        .from('mailing_lists')
        .select('*')
        .eq('is_active', true)
        .is('metadata->orderUploadStage', null)
        .order('created_at', { ascending: false })
      if (fallback.error) throw fallback.error
      return fallback.data || []
    }
    throw error
  }
  return data || []
}

export async function getMailingList(id: string): Promise<MailingList> {
  const supabase = createClient()
  const { data, error } = await supabase
    .from('mailing_lists')
    .select(`
      *,
      tags:mailing_list_tags(tag:tags(*)),
      records:mailing_list_records(*)
    `)
    .eq('id', id)
    .eq('is_active', true)
    .is('metadata->orderUploadStage', null)
    .single()

  if (error) throw error
  return data
}

// Deleting a list also removes associated recipients, exclusions and history.
export const createMailingList: (list: CreateMailingListPayload) => Promise<MailingList> = blockListChange
export const deleteMailingList: (id: string, scope?: ListEdit) => Promise<void> = blockListChange

// =================================================================================
// Mailing List Record Functions
// =================================================================================

export async function getMailingListRecords(
  listId?: string,
  filters?: {
    search?: string
    status?: string
    tags?: string[]
    limit?: number
    offset?: number
  }
): Promise<{ data: MailingListRecord[]; count: number }> {
  const supabase = createClient()
  // Uploads stay inactive until all batches are saved. Filter the parent before counting records.
  let query = supabase
    .from('mailing_list_records')
    .select('*, mailing_lists!inner()', { count: 'exact' })
    .eq('mailing_lists.is_active', true)
    .is('mailing_lists.metadata->orderUploadStage', null)

  if (listId) {
    query = query.eq('mailing_list_id', listId)
  }

  if (filters?.search) {
    query = query.or(`full_name.ilike.%${filters.search}%,address_line1.ilike.%${filters.search}%`)
  }

  if (filters?.status) {
    query = query.eq('status', filters.status)
  }

  const { data, error, count } = await query
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .range(filters?.offset || 0, (filters?.offset || 0) + (filters?.limit || 10) - 1)

  if (error) throw error
  return { data: data || [], count: count || 0 }
}

export const createMailingListRecord: (
  mailingListId: string, recordData: Omit<MailingListRecord, 'id' | 'created_at' | 'updated_at'>,
) => Promise<MailingListRecord> = blockListChange

export const deleteMailingListRecord: (id: string, scope?: RecordEdit) => Promise<void> = blockListChange

export const bulkImportRecords: (
  listId: string, records: Partial<MailingListRecord>[],
) => Promise<MailingListRecord[]> = rejectStandaloneRows

// =================================================================================
// Tag Functions
// =================================================================================

export async function getTags(): Promise<Tag[]> {
  const supabase = createClient()
  const { data, error } = await supabase.from('tags').select('*').order('name')
  if (error) throw error
  return data || []
}

export async function createTag(name: string, color?: string): Promise<Tag> {
  const supabase = createClient()
  const { data, error } = await supabase.from('tags').insert({ name, color }).select().single()
  if (error) throw error
  return data
}

export async function addTagToList(listId: string, tagId: string): Promise<void> {
  const supabase = createClient()
  const { error } = await supabase.from('mailing_list_tags').insert({ mailing_list_id: listId, tag_id: tagId })
  if (error) throw error
}

export async function removeTagFromList(listId: string, tagId: string): Promise<void> {
  const supabase = createClient()
  const { error } = await supabase.from('mailing_list_tags').delete().match({ mailing_list_id: listId, tag_id: tagId })
  if (error) throw error
}

export const addTagToRecord: (recordId: string, tagId: string) => Promise<void> = blockListChange
export const removeTagFromRecord: (recordId: string, tagId: string) => Promise<void> = blockListChange

export { getListVersionHistory } from '@/lib/mailing-lists/verified-list-history'
export type { VersionSummary as MailingListVersion } from '@/lib/mailing-lists/verified-list-history'
