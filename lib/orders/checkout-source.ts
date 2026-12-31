import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { CheckoutError } from './checkout-errors'
import {
  MAX_CHECKOUT_RECORDS, normalizeInlineRecords, normalizeSavedListRecord,
  sourceDigest, type CheckoutSourceRecord,
} from './checkout-records'

const PAGE_SIZE = 1000
const SOURCE_COLUMNS = [
  'id', 'address_line1', 'address_line2', 'city', 'state', 'zip_code',
  'first_name', 'last_name', 'email', 'phone', 'additional_data',
].join(', ')

export interface CheckoutListData {
  selectedListId?: string
  manualRecords?: Record<string, unknown>[]
  selectedRecords?: string[]
}

export interface CheckoutSource {
  kind: 'saved_list' | 'inline'
  listId: string | null
  records: CheckoutSourceRecord[]
  digest: string
}

async function assertListAccess(supabase: SupabaseClient, userId: string, listId: string) {
  const { data, error } = await supabase.from('mailing_lists')
    .select('id, created_by, team_id').eq('id', listId).maybeSingle()
  if (error) throw new CheckoutError(500, 'Failed to load mailing list.')
  if (!data) throw new CheckoutError(404, 'Mailing list not found.')
  const result = z.object({
    id: z.string().uuid(), created_by: z.string().nullable(), team_id: z.string().nullable(),
  }).safeParse(data)
  if (!result.success || result.data.id.toLowerCase() !== listId) {
    throw new CheckoutError(500, 'Mailing list access could not be verified.')
  }
  const list = result.data
  if (list.created_by === userId) return
  if (list.team_id) {
    const { data: profile, error: profileError } = await supabase.from('user_profiles')
      .select('team_id').eq('user_id', userId).maybeSingle()
    if (profileError) throw new CheckoutError(500, 'Mailing list access could not be verified.')
    if (profile?.team_id === list.team_id) return
  }
  throw new CheckoutError(403, 'Access denied to this mailing list.')
}

async function readCount(supabase: SupabaseClient, listId: string): Promise<number> {
  const { count, error } = await supabase.from('mailing_list_records')
    .select('id', { count: 'exact', head: true }).eq('mailing_list_id', listId)
  if (error || count === null || !Number.isSafeInteger(count) || count < 0) {
    throw new CheckoutError(500, 'Mailing list record count could not be verified.')
  }
  return count
}

async function loadSavedRecords(supabase: SupabaseClient, listId: string) {
  const expectedCount = await readCount(supabase, listId)
  if (expectedCount === 0) throw new CheckoutError(400, 'Mailing list has no records.')
  if (expectedCount > MAX_CHECKOUT_RECORDS) {
    throw new CheckoutError(413, 'Source exceeds the checkout record limit.')
  }
  const records: CheckoutSourceRecord[] = []
  let lastId: string | undefined
  while (records.length < expectedCount) {
    let query = supabase.from('mailing_list_records').select(SOURCE_COLUMNS)
      .eq('mailing_list_id', listId).order('id', { ascending: true }).limit(PAGE_SIZE)
    if (lastId) query = query.gt('id', lastId)
    const { data, error } = await query
    if (error) throw new CheckoutError(500, 'Failed to load mailing list records.')
    if (!Array.isArray(data) || data.length === 0 || records.length + data.length > expectedCount) {
      throw new CheckoutError(409, 'Mailing list changed or could not be read completely. Validate it again.')
    }
    for (const row of data) {
      const record = normalizeSavedListRecord(row)
      if (lastId && record.id <= lastId) {
        throw new CheckoutError(409, 'Mailing list record order changed. Validate it again.')
      }
      records.push(record)
      lastId = record.id
    }
  }
  if (await readCount(supabase, listId) !== expectedCount) {
    throw new CheckoutError(409, 'Mailing list record count changed. Validate it again.')
  }
  return records
}

export async function loadCheckoutSource(
  supabase: SupabaseClient,
  userId: string,
  listData: CheckoutListData,
  columnMapping: unknown
): Promise<CheckoutSource> {
  if (!listData || typeof listData !== 'object' || Array.isArray(listData)) {
    throw new CheckoutError(400, 'A complete checkout source is required.')
  }
  if (listData.selectedRecords !== undefined && (
    !Array.isArray(listData.selectedRecords) || listData.selectedRecords.length > 0
  )) {
    throw new CheckoutError(400, 'Selected record subsets are not supported. Use the complete mailing list.')
  }
  if (listData.selectedListId !== undefined) {
    const parsedId = z.string().uuid().safeParse(listData.selectedListId)
    if (!parsedId.success) throw new CheckoutError(400, 'Mailing list ID is invalid.')
    const listId = parsedId.data.toLowerCase()
    await assertListAccess(supabase, userId, listId)
    const records = await loadSavedRecords(supabase, listId)
    return { kind: 'saved_list', listId, records, digest: sourceDigest(records) }
  }
  const records = normalizeInlineRecords(listData.manualRecords ?? [], columnMapping)
  return { kind: 'inline', listId: null, records, digest: sourceDigest(records) }
}
