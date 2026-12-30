// Pure Redstone Mail mapping — no IO, no Supabase, no fetch. The client
// (redstone-client.ts) applies these decisions.
//
// Order contract: https://redstonemail.com/apis/documentation (reviewed 2026-12-17).
// Field choices remain provisional until Redstone verifies the YLS account.
// NOTE: the former dev-docs/api-redstone.md was NOT Redstone documentation — it
// was fabricated (wrong host, wrong endpoint, wrong key format) and is archived
// at archive/api-redstone-fabricated-2026-08/. Verified against the live API on
// 2026-08-01.

import { neutralizeSpreadsheetFormula } from './dispatch-core'
import type { PostcardColor } from '@/lib/orders/postcard-print'

/** Job types modeled by YLS. */
export type RedstoneJobType = 'Letter' | 'Post Card' | 'Snap Pack' | 'Self Mailer'

export interface RedstoneOrderInput {
  /** Company-scoped duplicate check. This does not guarantee a replayable receipt. */
  orderId: string
  campaignName: string
  recordCount: number
  /** Publicly fetchable CSV of recipients. */
  dataUrl: string
  /** Publicly fetchable artwork (the approved proof). */
  artUrl?: string | null
  mailPieceFormat?: string | null
  printColor?: PostcardColor
  postageType?: string | null
  serviceLevel?: string | null
  notes?: string | null
  /** YYYY-MM-DD. Redstone rejects past dates. */
  dueDate: string
  /** false only once the integration is signed off by both sides. */
  apiTest: boolean
}

/**
 * Piece format → Redstone job geometry.
 *
 * PROVISIONAL: these mappings are our reading of the spec and must be confirmed
 * with Redstone during onboarding (their doc says they will map our vocabulary
 * to theirs). Keeping the whole table in one place so a correction is one edit.
 */
export function mapJobType(mailPieceFormat?: string | null): {
  jobtype: RedstoneJobType
  postcardH?: string
  postcardW?: string
  num_inserts?: string
} {
  switch (mailPieceFormat) {
    case 'postcard_4x6':
      return { jobtype: 'Post Card', postcardH: '4', postcardW: '6' }
    case 'postcard_6x9':
      return { jobtype: 'Post Card', postcardH: '6', postcardW: '9' }
    case 'postcard_6x11':
      return { jobtype: 'Post Card', postcardH: '6', postcardW: '11' }
    case 'postcard_5x7':
      return { jobtype: 'Post Card', postcardH: '5', postcardW: '7' }
    case 'letter_folded':
    case 'letter_8_5x11':
      return { jobtype: 'Letter', num_inserts: '1' }
    default:
      throw new Error('Unknown print format')
  }
}

/** Our postage option → Redstone's postage_class + postage_type pair. */
export function mapPostage(postageType?: string | null): {
  postage_class: string
  postage_type: string
} {
  switch (postageType) {
    case 'first_class_forever':
      return { postage_class: 'Full Rate (Stamp Only)', postage_type: 'Stamp' }
    case 'first_class_discounted':
      return { postage_class: 'First Class Pre-Sort', postage_type: 'Permit Imprint' }
    case 'standard':
      return { postage_class: 'Standard', postage_type: 'Permit Imprint' }
    default:
      throw new Error('Unknown postage')
  }
}

/**
 * Service level → Redstone distribution type. PROVISIONAL: Redstone's list has
 * no "ship back to the customer" option, so the non-mailing levels use Will
 * Call, which is the closest documented value. Confirm at onboarding.
 */
export function mapDistType(serviceLevel?: string | null): string {
  switch (serviceLevel) {
    case 'full_service':
      return 'None'
    case 'ship_processed':
    case 'print_only':
      return 'Will Call'
    default:
      throw new Error('Unknown service level')
  }
}

/** Lead time in calendar days before the job is due, by service level. */
const LEAD_DAYS: Record<string, number> = {
  full_service: 7,
  ship_processed: 5,
  print_only: 3,
}

/**
 * Redstone requires a duedate and rejects dates in the past, but we never ask
 * the customer for one — derive it from the service level.
 */
export function deriveDueDate(from: Date, serviceLevel?: string | null): string {
  const days = LEAD_DAYS[serviceLevel ?? ''] ?? 7
  const due = new Date(from.getTime())
  due.setUTCDate(due.getUTCDate() + days)
  return due.toISOString().slice(0, 10)
}

// Redstone's recognized header synonyms (spec 3.1). Our own vendor CSV uses
// Address_1/Zip_Code, which are NOT on their list — hence a separate builder
// rather than reusing dispatch-core's buildRecipientCsv.
const REDSTONE_COLUMNS = [
  'First',
  'Last',
  'address',
  'address2',
  'City',
  'State',
  'zip',
  'Company',
] as const

const FIELD_KEYS = [
  'first_name',
  'last_name',
  'address_line_1',
  'address_line_2',
  'city',
  'state',
  'zip_code',
  'company',
] as const

/**
 * Redstone's spec: "The file should not contain any special characters, UTF-8
 * or upper ASCII sequences." So rather than quoting commas the way normal CSV
 * would, strip the characters that could break a strict parser — their intake
 * is picky and a mangled parse silently mails to the wrong address.
 */
export function sanitizeRedstoneCell(value: unknown): string {
  if (value == null) return ''
  const cleaned = String(value)
    .normalize('NFKD')
    // Drop combining marks left by the decomposition (é -> e).
    .replace(/[̀-ͯ]/g, '')
    // Anything outside printable ASCII becomes a space.
    .replace(/[^\x20-\x7E]/g, ' ')
    // Structural characters a bare-CSV parser would trip on.
    .replace(/["',]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  // Applied last, after the apostrophe strip above would have eaten the guard.
  // Redstone parses this file programmatically, but a human on their side may
  // still open it in Excel — same formula-execution risk as the email path.
  return neutralizeSpreadsheetFormula(cleaned)
}

export function redstonePreservesRecipients(records: Record<string, unknown>[]) {
  return records.every(row => FIELD_KEYS.every(key => String(row[key] ?? '') === sanitizeRedstoneCell(row[key])))
}

export function buildRedstoneCsv(records: Record<string, unknown>[]): string {
  if (!redstonePreservesRecipients(records)) throw new Error('Recipient conversion needs review')
  const rows = records.map((record) =>
    FIELD_KEYS.map((key) => sanitizeRedstoneCell(record[key])).join(',')
  )
  return [REDSTONE_COLUMNS.join(','), ...rows].join('\n') + '\n'
}

/**
 * Redstone fetches `data`/`art` itself via cURL, so the URLs must be reachable
 * from the public internet. Local dev URLs fail on their side with an opaque
 * error, so refuse early with something actionable.
 */
export function assertPublicFileUrl(url: string, label: string): void {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    throw new Error(`${label} URL is not a valid absolute URL`)
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`${label} URL must use http or https`)
  }
  if (parsed.username || parsed.password) {
    throw new Error(`${label} URL must not embed credentials`)
  }
  if (url.length > 2048) {
    throw new Error(`${label} URL exceeds Redstone's 2048-character limit`)
  }
  const host = parsed.hostname.toLowerCase()
  const isLocal =
    host === 'localhost' ||
    host.endsWith('.local') ||
    host === '::1' ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  if (isLocal) {
    throw new Error(
      `${label} URL points at ${host}, which Redstone cannot reach. ` +
        'Dispatching to Redstone requires publicly reachable storage URLs.'
    )
  }
}

/**
 * A vendor opts into API dispatch by setting contact_info.integration to
 * "redstone". Everyone else keeps the email hand-off, which stays the fallback
 * path rather than being replaced.
 */
export function isRedstoneVendor(contactInfo: unknown): boolean {
  if (!contactInfo || typeof contactInfo !== 'object') return false
  const flag = (contactInfo as Record<string, unknown>).integration
  return typeof flag === 'string' && flag.trim().toLowerCase() === 'redstone'
}

/** The JSON body Redstone's createOrder expects. */
export function buildOrderPayload(input: RedstoneOrderInput): Record<string, unknown> {
  if (!input.artUrl || typeof input.apiTest !== 'boolean' || !input.campaignName.trim() ||
      !/^[a-zA-Z0-9 ._/-]{1,100}$/.test(input.orderId) || !input.orderId.trim() ||
      (!input.apiTest && (!input.notes?.trim() || input.notes.length > 500 || input.serviceLevel !== 'full_service'))) {
    throw new Error('Review artwork, mailing service and confirmed print instructions')
  }
  assertPublicFileUrl(input.dataUrl, 'Recipient data')
  assertPublicFileUrl(input.artUrl, 'Artwork')
  if (input.mailPieceFormat === 'postcard_4x6' && input.printColor !== '4/1' && input.printColor !== '4/4') {
    throw new Error('Review the approved postcard print color')
  }

  if (!Number.isSafeInteger(input.recordCount) || input.recordCount < 1) throw new Error('Invalid piece count')
  const job = mapJobType(input.mailPieceFormat)
  const postage = mapPostage(input.postageType)
  const distribution = mapDistType(input.serviceLevel)

  return {
    id: input.orderId,
    name: input.campaignName.slice(0, 255),
    duedate: input.dueDate,
    qty_est: input.recordCount,
    notes: (input.notes?.trim() || 'Fictional proof preparation test only. Do not print or mail.').slice(0, 500),
    ...job,
    ...(job.postcardH && { postcardH: Number(job.postcardH), postcardW: Number(job.postcardW) }),
    color: input.printColor ?? '4/4',
    bleeds: true,
    ...postage,
    ...(postage.postage_class === 'Standard' && { dist_type: distribution }),
    api_test: input.apiTest,
    files: [{ type: 'data', url: input.dataUrl }, { type: 'art', url: input.artUrl }],
  }
}

/**
 * Redstone answers a rejected payload with a full HTML error page, so raw
 * bodies are large and unbounded. Cap what we persist.
 */
export const MAX_RAW_BODY_CHARS = 8000

export interface RedstoneRawResponse {
  status: number
  headers: Record<string, string>
  body: string
  truncated: boolean
  at: string
}

/**
 * Keep the verbatim response, redacted and bounded, so a vendor asking "what
 * exactly did you get back?" can be answered.
 *
 * This exists because we could NOT answer that question on 2026-08-03: the
 * client classified each failure and threw the body away, so when Redstone
 * asked for the error id their endpoint mints, we had nothing. Against a
 * brand-new third-party API the raw failure body is the artifact you will be
 * asked for later.
 */
export function buildRawResponse(input: {
  status: number
  headers: Record<string, string>
  body: string
  apiKey: string
  at: string
}): RedstoneRawResponse {
  const redact = (s: string) =>
    input.apiKey ? s.split(input.apiKey).join('***') : s

  const headers: Record<string, string> = {}
  for (const [k, v] of Object.entries(input.headers)) {
    headers[k.toLowerCase()] = redact(v)
  }

  const truncated = input.body.length > MAX_RAW_BODY_CHARS
  return {
    status: input.status,
    headers,
    body: redact(truncated ? input.body.slice(0, MAX_RAW_BODY_CHARS) : input.body),
    truncated,
    at: input.at,
  }
}

export type RedstoneOutcome =
  /** Redstone accepted the job. */
  | { kind: 'accepted'; message: string }
  /** This order id already exists. Verify the exact submission before any further action. */
  | { kind: 'duplicate'; message: string }
  /** A human must look at it. Never retry — it will fail identically. */
  | { kind: 'permanent'; message: string }

// A missing reply can follow a successful submission. Preserve that reservation
// for reconciliation. Never derive the expected mode or order from the reply.
export function classifyRedstoneResponse(
  status: number, rawBody: string, expected?: { orderId: string; apiTest: boolean }
): RedstoneOutcome {
  const hold: RedstoneOutcome = { kind: 'permanent', message: 'Verify the original Redstone submission before proceeding.' }
  const duplicate: RedstoneOutcome = { kind: 'duplicate', message: 'Check the existing Redstone order against this submission.' }
  if (status === 409) return duplicate

  let body: unknown
  try {
    body = JSON.parse(rawBody)
  } catch {
    return hold
  }
  if (!isReceiptObject(body)) return hold
  const data = body.data
  const sections = isReceiptObject(data) ? [body, data] : [body]
  const messages = sections.flatMap(part => [part.msg, part.message, part.status])
    .filter(value => typeof value === 'string').join(' ')
  if (/duplicate|already exists/i.test(messages) || sections.some(part => part.duplicate === true)) return duplicate
  if (/where did you come from/i.test(messages)) return { kind: 'permanent', message: 'Redstone rejected the API key' }
  if (status !== 201 || !expected || typeof expected.apiTest !== 'boolean' ||
      typeof expected.orderId !== 'string' || !expected.orderId.trim() || body.success !== true ||
      !isReceiptObject(data) || data.ext_id !== expected.orderId) return hold

  const environment = expected.apiTest ? 'sandbox' : 'production'
  if (body.environment !== environment || /\b(error|failed|failure|rejected|invalid|cancelled|canceled)\b/i.test(messages) ||
      (!expected.apiTest && /\b(sandbox|test mode|test order)\b/i.test(messages))) return hold
  for (const part of sections) {
    if ((part.success !== undefined && part.success !== true) || (part.fail !== undefined && part.fail !== false) ||
        (part.environment !== undefined && part.environment !== environment) ||
        (part.ext_id !== undefined && part.ext_id !== expected.orderId) ||
        (part.api_test !== undefined && part.api_test !== expected.apiTest) ||
        (part.sandbox !== undefined && part.sandbox !== expected.apiTest) ||
        (part.test_mode !== undefined && part.test_mode !== expected.apiTest) ||
        (part.error != null && part.error !== false) ||
        (part.errors != null && (!Array.isArray(part.errors) || part.errors.length > 0))) return hold
  }
  if (expected.apiTest && (data.api_test !== true || typeof data.job_id !== 'string' || !data.job_id.trim())) return hold
  return { kind: 'accepted', message: 'Redstone confirmed the submitted order.' }
}

function isReceiptObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}
