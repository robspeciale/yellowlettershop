import type { SupabaseClient } from '@supabase/supabase-js'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { mapDirectRecords, readAllPages, uploadSchema } from './accuzip-intake'
import { savedRecipients } from './saved-recipients'
import { currentExclusionIssue, unknownEligibility as unknown } from './validation-exclusions'
export { excludedAddressIssue, exclusionIssue } from './validation-exclusions'
import { postalKey, street } from './postal-key'
import { recentAddress, sameAddressResult } from './validation-reuse'
import { evaluateOwnedFinishedJob, type ValidationJobRow, type VerifiedRecipient } from './validation-job'

type Row = Record<string, unknown>
type DbRow = Row & { id: string }
type Job = ValidationJobRow & { records_data?: unknown; completed_at?: string | null }
const changed = 'Recipients changed. Check the list again and approve the new price and proof.'
const rows = z.array(z.record(z.unknown())).min(1)
const uuid = z.string().uuid()
const destination = z.object({
  id: uuid, first_name: z.string().nullish(), last_name: z.string().nullish(), company: z.string().nullish(),
  address_line_1: z.string().trim().min(1), address_line_2: z.string().nullish(),
  city: z.string().trim().min(1), state: z.string().regex(/^[A-Z]{2}$/),
  zip: z.string().regex(/^\d{5}-\d{4}$/), zip_code: z.string(),
})

// A normalized postal key flags possible duplicates. It is never evidence that
// the personalized copy belongs to the same recipient or address version.
function ambiguousUnit(row: Row) {
  const line = street(row)
  return /\bUNIT$/.test(line) || (line.match(/\bUNIT\b/g)?.length ?? 0) > 1
}

export function recipientSetIssue(records: readonly Row[]): string | null {
  if (!Array.isArray(records) || records.length === 0) return unknown
  const ids = new Set<string>()
  const addresses = new Set<string>()
  for (const record of records) {
    const result = destination.safeParse(record)
    if (!result.success) return unknown
    const row = result.data
    const first = Boolean(row.first_name?.trim()), last = Boolean(row.last_name?.trim())
    if (record.excluded === true || row.zip !== row.zip_code || ambiguousUnit(row) ||
        first !== last || (!first && !row.company?.trim())) return unknown
    const id = row.id.toLowerCase()
    const address = postalKey(row)
    if (!address || ids.has(id) || addresses.has(address)) return unknown
    ids.add(id)
    addresses.add(address)
  }
  return null
}

function obj(value: unknown): Row {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Row : {}
}

const fields = ['id', 'first_name', 'last_name', 'company', 'address_line_1', 'address_line_2',
  'city', 'state', 'zip', 'email', 'phone']

export function sameSources(a: Row[], b: Row[]) {
  const seen = new Set<string>()
  return a.length > 0 && a.length === b.length && a.every((r, i) => {
    const id = uuid.safeParse(r.id)
    if (!id.success || seen.has(id.data.toLowerCase())) return false
    seen.add(id.data.toLowerCase())
    return fields.every(k => (r[k] ?? '') === (b[i][k] ?? ''))
  })
}

// Permit normalized abbreviations and an added ZIP extension. A different
// destination needs fresh evidence, even when every output repeats the change.
function sameDestination(raw: Row, recipient: VerifiedRecipient) {
  const locality = (value: unknown) => typeof value === 'string' ? value.trim().toUpperCase() : ''
  const zip = String(raw.zip ?? '').trim().replace('-', '')
  return postalKey(raw) === postalKey(recipient) &&
    locality(raw.city) === locality(recipient.city) && locality(raw.state) === recipient.state &&
    (zip.length === 5 || zip === recipient.zip.replace('-', ''))
}

// Inspect all input identities, including rows skipped as undeliverable.
// Production also checks owner access, exclusion lists and validation freshness.
export function matchRecipientSelection(job: Job, userId: string, recipients: Row[]) {
  const source = rows.safeParse(job.records_data)
  const validated = rows.safeParse(job.validated_records)
  if (!source.success || !validated.success || source.data.length !== job.total_records ||
      !sameSources(source.data, validated.data)) return null
  const evaluated = evaluateOwnedFinishedJob(job, userId)
  if (!evaluated.ok || !isDeepStrictEqual(evaluated.recipients, recipients) || recipientSetIssue(recipients)) {
    return null
  }

  const originals = new Map(source.data.map(r => [r.id, r]))
  const destinations = new Map(evaluated.recipients.map(row => [postalKey(row), row.id]))
  for (const original of source.data) {
    const key = postalKey(original)
    // Also check undeliverable rows for a collision with an active destination.
    if (key && destinations.has(key) && destinations.get(key) !== original.id) return null
  }
  for (const recipient of evaluated.recipients) {
    const raw = originals.get(recipient.id)
    const extension = recipient.standardized_address.zip_plus_4
    if (!raw || raw.excluded === true || recipient.was_standardized !== true || recipient.validation_errors !== null ||
        (extension && !recipient.zip.endsWith('-' + extension)) ||
        ambiguousUnit(raw) || !sameDestination(raw, recipient)) return null
  }
  return { source, validated }
}

const columns = 'id,address_line1,address_line2,city,state,zip_code,first_name,last_name,email,phone,additional_data,metadata,status,data_source'

export function ownedRecipientJob(db: SupabaseClient, owner: string, jobId: string) {
  return db.from('accuzip_validation_jobs')
    .select('id,user_id,status,total_records,deliverable_count,validated_records,column_mapping,records_data,completed_at')
    .eq('id', jobId).eq('user_id', owner).maybeSingle()
}

export async function recipientIssue(
  db: SupabaseClient, userId: string, state: Row, job: Job, recipients: VerifiedRecipient[],
  storedOrder: boolean, now = Date.now(),
): Promise<string | null> {
  const age = now - Date.parse(job.completed_at ?? '')
  if (job.user_id !== userId || job.column_mapping?.validationMode !== 'live' ||
      !(age >= 0 && age < 86_400_000)) return 'Check the addresses again. Verification is missing or expired.'
  const checked = matchRecipientSelection(job,userId,recipients)
  if (!checked) return unknown
  const { source, validated } = checked
  const reusedFrom = obj(job.column_mapping).reusedFrom
  if (reusedFrom != null) {
    const input = z.object({ id: uuid, address_line_1: z.string(), address_line_2: z.string(),
      city: z.string(), state: z.string(), zip: z.string() }).safeParse(source.data[0])
    if (!input.success || job.total_records !== 1 || recipients.length !== 1) return unknown
    const latest = await recentAddress(db, userId, input.data, now)
    if (!sameAddressResult(latest, reusedFrom, job.completed_at, validated.data[0])) return changed
  }
  const list = obj(obj(state.dataAndMapping).listData ?? state.listData)
  const listId = job.column_mapping.mailingListId ?? null
  if ((list.selectedListId ?? null) !== listId || (list.selectedRecords != null &&
      (!Array.isArray(list.selectedRecords) || list.selectedRecords.length))) return changed
  if (storedOrder && !isDeepStrictEqual(state.fulfillmentRecipients, recipients)) return changed

  if (listId) {
    if (!uuid.safeParse(listId).success) return unknown
    const { data, error } = await db.from('mailing_lists').select('id')
      .eq('id', listId).eq('created_by', userId).eq('is_active', true).is('metadata->orderUploadStage', null).maybeSingle()
    if (error || !data) return unknown
    const current = await readAllPages<DbRow>((from, to) => db.from('mailing_list_records')
      .select(columns, { count: 'exact' }).eq('mailing_list_id', listId).eq('status', 'active')
      .order('created_at').order('id').range(from, to))
    const saved = savedRecipients(current)
    if (!saved || !sameSources(source.data, saved)) return changed
  } else if (!storedOrder) {
    const manual = rows.safeParse(list.manualRecords)
    const mapping = uploadSchema.shape.columnMapping.safeParse(job.column_mapping)
    if (!manual.success || !mapping.success ||
        !sameSources(source.data, mapDirectRecords(manual.data, mapping.data).map(r => ({ ...r })))) return changed
  }

  return currentExclusionIssue(db, userId, source.data, recipients)
}
