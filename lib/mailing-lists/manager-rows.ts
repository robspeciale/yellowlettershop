import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { readDirectoryPages, readDirectoryTags } from './directory-tags'

// Keep the browser projection small. An unavailable count or omitted page
// must not appear as an empty list. These reads use the caller's own session.
const identifier = z.string().uuid()
const text = z.string().nullable()
const list = z.object({
  id: identifier, name: z.string(), is_active: z.literal(true),
  created_by: identifier.nullable(), record_count: z.number().int().safe().nonnegative(),
  created_at: text, updated_at: text,
}).strict()
export const recordFields = 'id,mailing_list_id,status,first_name,last_name,address_line1,address_line2,city,state,zip_code,phone,email,external_id,created_at,updated_at,modified_by'
export const directoryRecord = z.object({
  id: identifier, mailing_list_id: identifier, first_name: text, last_name: text,
  address_line1: text, address_line2: text, city: text, state: text, zip_code: text,
  phone: text, email: text, external_id: text, created_at: text, updated_at: text,
  modified_by: identifier.nullable(), status: z.enum(['active', 'doNotContact', 'returnedMail']).nullable(),
})

export type DirectoryList = z.infer<typeof list> & {
  tagsVerified: boolean
  tags: { tag: { id: string; name: string } }[]
}
export type DirectoryRecord = z.infer<typeof directoryRecord>

export async function readDirectory(
  db: SupabaseClient, owner: string, signal = new AbortController().signal,
): Promise<DirectoryList[]> {
  identifier.parse(owner)
  const rows = await readDirectoryPages(
    signal, (start, end) => db.from('mailing_lists')
      .select('id,name,record_count,is_active,created_at,created_by,updated_at', { count: 'exact' })
      .eq('is_active', true).order('id').range(start, end).abortSignal(signal),
    raw => list.parse(raw), row => row.id,
  )
  const tags = await readDirectoryTags(db, owner, signal, new Set(rows.map(row => row.id)))
  signal.throwIfAborted()
  return rows.map(row => ({ ...row, tagsVerified: tags !== null, tags: tags?.get(row.id) ?? [] }))
}

const columns = new Map([
  ['name', 'last_name'], ['address', 'address_line1'], ['city', 'city'], ['state', 'state'],
  ['zipCode', 'zip_code'], ['status', 'status'], ['phone', 'phone'], ['email', 'email'],
  ['createdAt', 'created_at'], ['modifiedAt', 'updated_at'], ['modifiedBy', 'modified_by'], ['id', 'id'],
])

export async function readRecordPage(
  db: SupabaseClient,
  view: { kind: 'selected'; id: string } | { kind: 'all' },
  options: { offset: number; limit: number; sort: { column: string; direction: 'asc' | 'desc' }; signal: AbortSignal },
) {
  const { offset, limit, sort, signal } = options
  signal.throwIfAborted()
  if ((view.kind !== 'selected' && view.kind !== 'all') ||
      !Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) || limit < 1 ||
      !Number.isSafeInteger(offset + limit) || !['asc', 'desc'].includes(sort.direction)) {
    throw Error('Invalid record page')
  }
  const selection = view.kind === 'selected' ? identifier.parse(view.id) : null
  const column = columns.get(sort.column)
  if (!column) throw Error('Unknown record sort')
  let query = db.from('mailing_list_records').select(
    recordFields + ',mailing_lists!inner()',
    { count: 'exact' },
  ).eq('mailing_lists.is_active', true)
  if (selection) query = query.eq('mailing_list_id', selection)
  query = query.order(column, { ascending: sort.direction === 'asc' })
  if (column !== 'id') query = query.order('id', { ascending: false })
  const { data, error, count } = await query.range(offset, offset + limit - 1).abortSignal(signal)
  if (error || count === null) throw Error('Mailing record count unavailable')
  return { data: directoryRecord.array().parse(data), count }
}
