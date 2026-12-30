import { createHmac } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { orderUploadId } from './upload-id'
import { mapRowToRecord } from './upload-list-mapper'
import { uploadMetadata } from './saved-recipients'

type Row = Record<string, unknown>
type Upload = {
  name?: string
  mappedFields: Record<string, string | null>
  rows: Row[]
}

export async function uploadTeam(db: SupabaseClient, owner: string): Promise<string | null> {
  const { data, error } = await db.from('team_members').select('team_id')
    .eq('user_id', owner).eq('status', 'active').maybeSingle()
  if (error || (data && !z.string().uuid().safeParse(data.team_id).success)) throw Error('Cannot verify team')
  return data?.team_id ?? null
}

function ordered(row: Row) {
  return Object.keys(row).sort().map(key => [key, row[key]])
}

// A selected file gets one random attempt ID in the editor. The existing
// mailing_lists primary key serializes concurrent saves. Never accept a
// caller's list ID or use the attempt ID as proof of ownership.
export function uploadClaim(attempt: string, input: Upload) {
  const key = attempt.toLowerCase()
  const id = orderUploadId(key)
  const digest = createHmac('sha256', key)
  digest.update(JSON.stringify([input.name ?? null, ordered(input.mappedFields)]))
  for (const row of input.rows) digest.update(JSON.stringify(ordered(row)))
  return { id, metadata: { orderUpload: { version: 1, request: digest.digest('hex') } } }
}

export function uploadRecord(listId: string, input: Upload, index: number) {
  const row = input.rows[index]
  const record = mapRowToRecord(row, input.mappedFields, listId)
  const company = input.mappedFields.company
  if (company) record.additional_data[company] = String(row[company] ?? '').trim()
  return { ...record, metadata: uploadMetadata(index, company) }
}

// The stored list is editable. Matching a request receipt alone cannot prove
// the records are still the complete original selection.
const fields = 'first_name,last_name,middle_name,full_name,email,phone,address_line1,address_line2,city,state,zip_code,property_type,bedrooms,bathrooms,square_feet,year_built,estimated_value,loan_amount,loan_type,interest_rate,age,income,marital_status,data_source,mailing_list_id,validation_status,additional_data,metadata'
const columns = fields.split(',')

type Claim = ReturnType<typeof uploadClaim>

async function originalRows(db: SupabaseClient, id: string, input: Upload) {
  // Retain identifiers and positions between pages, not another mailing list.
  const positions = new Set<number>()
  const ids = new Set<string>()
  while (ids.size < input.rows.length) {
    const { data, error, count } = await db.from('mailing_list_records')
      .select(`id,status,is_valid,validation_errors,${fields}` as const, { count: 'exact' })
      .eq('mailing_list_id', id).order('id').range(ids.size, ids.size + 499)
    if (error || count !== input.rows.length || !data?.length || data.length > 500) return false
    for (const row of data as Row[]) {
      const position = (row.metadata as Row | null)?.uploadRow
      if (row.status !== 'active' || row.is_valid !== true || row.validation_errors != null ||
          typeof row.id !== 'string' || !row.id || ids.has(row.id) ||
          typeof position !== 'number' || !Number.isSafeInteger(position) ||
          position < 0 || position >= input.rows.length || positions.has(position)) return false
      ids.add(row.id)
      positions.add(position)
      const expected: Row = uploadRecord(id, input, position)
      if (columns.some(key => !isDeepStrictEqual(row[key] ?? null, expected[key] ?? null))) return false
    }
  }
  return ids.size === input.rows.length
}

const revision = z.object({ orderUploadStage: z.string().uuid() })

// A staged version comes from the database counter trigger. Never accept the
// initial placeholder as evidence that changes to child records are tracked.
export async function verifyUpload(
  db: SupabaseClient, owner: string, team: string | null, id: string, claim: Claim | null,
  input: Upload, active: boolean,
) {
  const readList = async () => {
    const { data, error } = await db.from('mailing_lists')
      .select('id,created_by,team_id,name,record_count,source_type,is_active,metadata,updated_at')
      .eq('id', id).eq('created_by', owner).eq('is_active', active).maybeSingle()
    if (error) throw Error('Cannot verify order upload')
    return data
  }
  const list = await readList()
  if (!active && list && list.record_count !== input.rows.length) throw Error('Inconsistent staged count')
  if (!list || list.id !== id || (claim && id !== claim.id) || list.created_by !== owner ||
      list.team_id !== team || list.is_active !== active || list.source_type !== 'upload' ||
      !list.name || (input.name && list.name !== input.name) || list.record_count !== input.rows.length ||
      !list.updated_at) return null
  const marker = revision.safeParse(list.metadata)
  if (!active && !marker.success) return null
  const metadata = active ? claim?.metadata ?? null : { ...claim?.metadata, ...marker.data }
  if (!isDeepStrictEqual(list.metadata, metadata) || !await originalRows(db, id, input) ||
      !isDeepStrictEqual(list, await readList()) || await uploadTeam(db, owner) !== team) return null
  if (active) {
    // Published records have their own timestamps. A normal edit must not
    // invalidate unrelated list manager saves by changing the parent version.
    const { count, error } = await db.from('mailing_list_records')
      .select('id', { count: 'exact', head: true }).eq('mailing_list_id', id)
      .eq('status', 'active').eq('is_valid', true).is('validation_errors', null)
      .is('modified_by', null).lte('updated_at', list.updated_at)
    if (error || count !== input.rows.length) return null
  }
  return { name: list.name as string, updated: list.updated_at as string, version: marker.data?.orderUploadStage }
}

export async function recoverUpload(db: SupabaseClient, owner: string, team: string | null,
  claim: Claim, input: Upload) {
  const saved = await verifyUpload(db, owner, team, claim.id, claim, input, true)
  return saved ? { mailingListId: claim.id, recordCount: input.rows.length, name: saved.name } : null
}
