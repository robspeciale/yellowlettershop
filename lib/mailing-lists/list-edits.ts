import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { directoryRecord, recordFields } from './manager-rows'
import type { UpdateMailingListPayload, UpdateMailingListRecordPayload } from '@/lib/supabase/mailing-lists'

export type ListEdit = { db: SupabaseClient; owner: string; signal: AbortSignal; version: string }
export type RecordEdit = ListEdit & { listId: string; listVersion: string }

const key = z.string().uuid()
const timestamp = z.string().datetime({ offset: true })
const name = z.string().trim().min(1).max(255)
const activeParent = z.object({ id: key, updated_at: timestamp, is_active: z.literal(true) })
const savedList = activeParent.extend({ name: z.string() })
const savedRecord = directoryRecord.extend({ mailing_lists: activeParent })
const fieldPatch = z.object({
  first_name: z.string().max(100).optional(), last_name: z.string().max(100).optional(),
  address_line1: z.string().max(255).optional(), city: z.string().max(100).optional(),
  state: z.string().max(2).optional(), zip_code: z.string().max(10).optional(),
  phone: z.string().max(20).optional(), email: z.string().max(255).optional(),
  status: z.enum(['doNotContact', 'returnedMail']).optional(),
}).strict().refine(value => Object.keys(value).length === 1 && typeof Object.values(value)[0] === 'string')

function check(id: string, scope?: ListEdit): asserts scope is ListEdit {
  if (!scope || !key.safeParse(id).success || !key.safeParse(scope.owner).success ||
      !timestamp.safeParse(scope.version).success) throw Error('Current list revision required')
  scope.signal.throwIfAborted()
}

// These are the only supported single-item changes in the manager. Never
// construct a client from a newer login or submit an arbitrary patch.
export async function updateMailingList(
  id: string, updates: UpdateMailingListPayload, scope?: ListEdit,
) {
  check(id, scope)
  const parsed = z.object({ name }).strict().safeParse(updates)
  if (!parsed.success) throw Error('Choose a valid list name')
  const { data, error } = await scope.db.from('mailing_lists')
    .update({ name: parsed.data.name, updated_at: new Date().toISOString() })
    .eq('id', id).eq('is_active', true).eq('updated_at', scope.version)
    .select('id,name,is_active,updated_at').abortSignal(scope.signal).single()
  scope.signal.throwIfAborted()
  const result = savedList.safeParse(data)
  if (error || !result.success || result.data.id !== id || result.data.name !== parsed.data.name ||
      result.data.updated_at === scope.version) throw Error('List change unconfirmed')
  return result.data
}

export async function updateMailingListRecord(
  id: string, updates: UpdateMailingListRecordPayload, scope?: RecordEdit,
) {
  check(id, scope)
  const patch = fieldPatch.safeParse(updates)
  if (!patch.success || !scope || !key.safeParse(scope.listId).success ||
      !timestamp.safeParse(scope.listVersion).success) throw Error('Unsupported record change')

  // A list can be withdrawn without changing its children's timestamps.
  // Recheck it before writing and inspect it again in the receipt. These
  // are separate requests, not a transactional database guarantee.
  const parent = await scope.db.from('mailing_lists').select('id,updated_at,is_active')
    .eq('id', scope.listId).eq('is_active', true).eq('updated_at', scope.listVersion)
    .abortSignal(scope.signal).single()
  scope.signal.throwIfAborted()
  const list = activeParent.safeParse(parent.data)
  if (parent.error || !list.success || list.data.id !== scope.listId ||
      list.data.updated_at !== scope.listVersion) throw Error('List no longer available')
  const { data, error } = await scope.db.from('mailing_list_records')
    .update({ ...patch.data, updated_at: new Date().toISOString(), modified_by: scope.owner })
    .eq('id', id).eq('mailing_list_id', scope.listId)
    .eq('updated_at', scope.version).eq('status', 'active')
    .select(recordFields + ',mailing_lists!inner(id,updated_at,is_active)').abortSignal(scope.signal).single()
  scope.signal.throwIfAborted()
  const result = savedRecord.safeParse(data)
  if (error || !result.success || result.data.id !== id || result.data.mailing_list_id !== scope.listId ||
      result.data.mailing_lists.id !== scope.listId || result.data.mailing_lists.updated_at !== scope.listVersion ||
      result.data.modified_by !== scope.owner || result.data.status !== (patch.data.status ?? 'active') ||
      !timestamp.safeParse(result.data.updated_at).success || result.data.updated_at === scope.version ||
      Object.entries(patch.data).some(([field, value]) => result.data[field as keyof typeof patch.data] !== value)) {
    throw Error('Record change unconfirmed')
  }
  return directoryRecord.parse(result.data)
}
