import { createHash } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { v5 as uuid } from 'uuid'
import { z } from 'zod'
import type { AccuzipRecord } from './accuzip-processor'

const day = 24 * 60 * 60 * 1000
const retryWindow = 5 * 60 * 1000
export const sinceValidation = (now: number) => new Date(now - day).toISOString()
export const recentColumns = 'id,user_id,column_mapping,status,total_records,deliverable_count,undeliverable_count,completed_at,created_at'

// Database uniqueness on the job ID also guards simultaneous submissions from different workers.
export function validationKey(userId: string, listId: string | null, records: AccuzipRecord[], now: number) {
  const fingerprint = createHash('sha256').update(JSON.stringify(['cass-v1', userId, listId, records])).digest('hex')
  const id = uuid(fingerprint + '/' + Math.floor(now / retryWindow), uuid.URL)
  return { fingerprint, id }
}

const address = z.object({
  address_line_1: z.string().trim().min(1), address_line_2: z.string(),
  city: z.string().trim().min(1), state: z.string().regex(/^[A-Z]{2}$/),
  zip: z.string().regex(/^\d{5}$/), zip_plus_4: z.string().regex(/^\d{4}$/),
})

type InputAddress = Pick<AccuzipRecord, 'id' | 'address_line_1' | 'address_line_2' | 'city' | 'state' | 'zip'>
function addressMatch(r: InputAddress) {
  return {
    address_line_1: r.address_line_1, address_line_2: r.address_line_2, city: r.city, state: r.state,
    zip: r.zip,
  }
}

type PastJob = {
  id: string
  user_id: string
  column_mapping: { validationMode?: string; fingerprint?: string; reusedFrom?: string } | null
  total_records: number
  status: string
  completed_at: string | null
  created_at: string
  deliverable_count: number | null
  undeliverable_count: number | null
  validated_records?: unknown
}

function verified(job: PastJob, userId: string, now: number) {
  const age = now - Date.parse(job.completed_at ?? '')
  return job.user_id === userId && job.column_mapping?.validationMode === 'live' &&
    job.status === 'completed' && age >= 0 && age < day &&
    job.deliverable_count !== null && job.undeliverable_count !== null &&
    Number.isInteger(job.deliverable_count) && Number.isInteger(job.undeliverable_count) &&
    job.deliverable_count >= 0 && job.undeliverable_count >= 0 &&
    job.deliverable_count + job.undeliverable_count === job.total_records
}

export function previousSubmission(job: PastJob, userId: string, fingerprint: string, count: number, now: number) {
  if (job.user_id !== userId || job.column_mapping?.validationMode !== 'live' ||
      job.column_mapping.fingerprint !== fingerprint || job.total_records !== count) return null
  if (verified(job, userId, now)) {
    return {
      jobId: job.id, status: 'completed', validationMode: 'live', reused: true,
      totalRecords: count, deliverableRecords: job.deliverable_count,
      undeliverableRecords: job.undeliverable_count, validatedAt: job.completed_at,
    }
  }
  if (now - Date.parse(job.created_at) < retryWindow) return 'pending'
  return null
}

function matchedRows(job: PastJob, record: InputAddress) {
  if (!Array.isArray(job.validated_records)) return []
  const match = addressMatch(record)
  return job.validated_records.filter(row => row && Object.entries(match).every(([k, v]) => row[k] === v))
}

// A newer rejection overrides an older positive result, even when the rejected row was in a batch.
export function latestAddress(jobs: PastJob[], userId: string, record: InputAddress, now: number) {
  const matches = jobs.filter(job => job.user_id === userId && job.column_mapping?.validationMode === 'live' &&
    !job.column_mapping.reusedFrom && job.status === 'completed' && matchedRows(job, record).length > 0)
  matches.sort((a, b) => Date.parse(b.completed_at ?? '') - Date.parse(a.completed_at ?? ''))
  if (!matches.length || matches.some(job => !Number.isFinite(Date.parse(job.completed_at ?? '')))) return null
  const latest = matches[0]
  if (matches[1] && Date.parse(latest.completed_at!) === Date.parse(matches[1].completed_at!)) return null
  return previousAddress(latest, userId, record, now)
}

// Reuse the address only. Names, record IDs and contact data must come from the current order.
export function previousAddress(job: PastJob, userId: string, record: InputAddress, now: number) {
  if (!verified(job, userId, now) || job.column_mapping?.reusedFrom || !job.deliverable_count ||
      !Array.isArray(job.validated_records) || job.validated_records.length !== job.total_records) return null
  if (job.validated_records.some(row => typeof row?.is_deliverable !== 'boolean') ||
      job.validated_records.filter(row => row.is_deliverable).length !== job.deliverable_count) return null
  const matches = matchedRows(job, record)
  if (!matches.length || matches.some(row => row.is_deliverable !== true ||
      row.was_standardized !== true || row.validation_errors !== null)) return null
  const result = address.safeParse(matches[0].standardized_address)
  if (!result.success || matches.some(row => Object.entries(result.data).some(([k, v]) =>
    row.standardized_address?.[k] !== v))) return null
  const a = result.data
  return {
    source: job.id, validatedAt: job.completed_at!,
    verdict: { recordId: record.id, valid: true, standardized: {
      line1: a.address_line_1, line2: a.address_line_2, state: a.state, city: a.city,
      zip: a.zip, plus4: a.zip_plus_4,
    } },
  }
}

// Check recent original evidence even when the requested job itself is already cached.
// Keep address text out of request URLs and limit downloads to the existing 8 × 500 row budget.
export async function recentAddress(db: SupabaseClient, userId: string, record: InputAddress, now: number) {
  const maxJobs = 8
  const maxRecords = 500
  const recent = <Columns extends string>(columns: Columns) => db.from('accuzip_validation_jobs').select(columns)
    .eq('user_id', userId).eq('status', 'completed').eq('column_mapping->>validationMode', 'live')
    .is('column_mapping->>reusedFrom', null).gte('completed_at', sinceValidation(now))
    .order('completed_at', { ascending: false }).order('id')
  const { data: jobs, error } = await recent('id,total_records,completed_at').limit(maxJobs + 1)
  if (error || !jobs) throw new Error('Cannot confirm validation history')
  const ids: string[] = []
  for (const job of jobs) {
    if (ids.length === maxJobs || !Number.isSafeInteger(job.total_records) ||
        job.total_records < 1 || job.total_records > maxRecords) break
    ids.push(job.id)
  }
  if (!ids.length) return null
  const { data: originals, error: lookupError } = await recent(`${recentColumns},validated_records` as const)
    .in('id', ids).lte('total_records', maxRecords).limit(maxJobs)
  if (lookupError || !originals) throw new Error('Cannot confirm validation history')
  if (originals.length !== ids.length || originals.some((job, i) => job.id !== ids[i] ||
      job.total_records !== jobs[i].total_records || job.completed_at !== jobs[i].completed_at)) return null
  const result = latestAddress(originals, userId, record, now)
  const firstUnread = jobs[ids.length]
  if (!result || !firstUnread) return result
  // An unread job at the same instant could contain a conflicting result for this address.
  return Date.parse(result.validatedAt) > Date.parse(firstUnread.completed_at ?? '') ? result : null
}

export function sameAddressResult(
  cached: ReturnType<typeof latestAddress>, source: unknown, validatedAt: unknown, row: unknown,
) {
  if (!cached || cached.source !== source || typeof validatedAt !== 'string' ||
      Date.parse(cached.validatedAt) !== Date.parse(validatedAt)) return false
  const stored = z.object({ is_deliverable: z.literal(true), validation_errors: z.null(),
    was_standardized: z.literal(true), standardized_address: address }).safeParse(row)
  if (!stored.success) return false
  const a = stored.data.standardized_address
  const b = cached.verdict.standardized
  return a.address_line_1 === b.line1 && a.address_line_2 === b.line2 &&
    a.city === b.city && a.state === b.state && a.zip === b.zip && a.zip_plus_4 === b.plus4
}
