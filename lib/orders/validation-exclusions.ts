import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { readAllPages } from './accuzip-intake'
import type { AccuzipRecord } from './accuzip-processor'
import { postalKey } from './postal-key'
import { savedExclusions } from './saved-recipients'

type Row = Record<string, unknown>
export const unknownEligibility = 'We could not confirm recipient eligibility. Review this mailing before continuing.'
export const excludedAddressIssue = 'This mailing contains an excluded address. Review your recipients before continuing.'

// Keep the same matching rules from validation through final order review.
// A record ID stops an edited row. The address stops a reimport with a new ID.
export function exclusionIssue(original: Row[], approved: Row[], exclusions: Row[]) {
  const identity = (r: Row) => typeof r.id === 'string' ? r.id.toLowerCase() : ''
  const ids = new Set(approved.map(identity))
  const keys = new Set<string>()
  if (!ids.size || ids.has('') || ids.size !== approved.length) return unknownEligibility
  for (const row of [...original.filter(r => ids.has(identity(r))), ...approved]) {
    const key = postalKey(row)
    if (!key) return unknownEligibility
    keys.add(key)
  }
  for (const row of exclusions) {
    if (ids.has(identity(row))) return excludedAddressIssue
    const key = postalKey(row)
    if (!key) return unknownEligibility
    if (keys.has(key)) return excludedAddressIssue
  }
  return null
}

const columns = 'id,address_line1,address_line2,zip_code,additional_data,metadata,data_source,status,mailing_lists!inner(created_by)'
export async function currentExclusionIssue(
  db: SupabaseClient, owner: string, original: Row[], selected: Row[],
) {
  // An inactive list may still contain a customer's instruction not to mail.
  // The service client has broad access. Scope every page and check its join.
  const excluded = await readAllPages<Row & { id: string }>((from, to) => db.from('mailing_list_records')
    .select(columns, { count: 'exact' }).eq('mailing_lists.created_by', owner)
    .or('status.neq.active,status.is.null').order('id').range(from, to))
  for (const row of excluded) {
    if (typeof row.id !== 'string' || !row.id || row.status === 'active' ||
        (row.status !== null && typeof row.status !== 'string') ||
        (row.mailing_lists as Row | null)?.created_by !== owner) return unknownEligibility
  }
  return exclusionIssue(original, selected, excluded.flatMap(savedExclusions))
}

const checked = z.object({
  id: z.string(), is_deliverable: z.boolean(), was_standardized: z.boolean(),
  standardized_address: z.object({
    address_line_1: z.string(), address_line_2: z.string().nullish(), zip: z.string(),
    city: z.string().optional(), state: z.string().optional(),
  }).optional(),
})

// Check all inputs before a provider operation. When the result is known,
// include any standardized address as well. Never trim a rejected selection
// into a different order or return a prior count with no supporting rows.
export async function validationExclusionIssue(
  db: SupabaseClient, owner: string, records: AccuzipRecord[],
  result?: { rows: unknown; deliverable: number | null; mode: 'live' | 'skipped_dev' },
) {
  const original = records.map(row => ({
    id: row.id, address_line_1: row.address_line_1, address_line_2: row.address_line_2, zip: row.zip,
  }))
  if (!result) return currentExclusionIssue(db, owner, original, original)
  if (!Array.isArray(result.rows) || result.rows.length !== records.length) return unknownEligibility
  const destinations: Row[] = []
  let deliverable = 0
  for (let i = 0; i < original.length; i++) {
    const parsed = checked.safeParse(result.rows[i])
    if (!parsed.success || original[i].id !== parsed.data.id) return unknownEligibility
    const { id, is_deliverable, was_standardized, standardized_address } = parsed.data
    if (is_deliverable) {
      if (result.mode !== 'skipped_dev' && !was_standardized) return unknownEligibility
      deliverable++
    }
    if (is_deliverable && was_standardized) {
      if (!standardized_address?.city?.trim() || !/^[a-z]{2}$/i.test(standardized_address.state ?? '')) {
        return unknownEligibility
      }
      destinations.push({ ...standardized_address, id })
    } else destinations.push(original[i])
  }
  if (deliverable !== result.deliverable) return unknownEligibility
  return currentExclusionIssue(db, owner, original, destinations)
}
