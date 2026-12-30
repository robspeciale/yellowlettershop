import { isDeepStrictEqual } from 'node:util'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import type { AccuzipRecord } from './accuzip-processor'
import { MAX_ROWS, uploadSchema } from './accuzip-intake'
import { validationMode } from './accuzip-mode'
import { validationExclusionIssue } from './validation-exclusions'
import { sameSavedInput, validationSelection } from './validation-selection'
import { validationReceipt } from './validation-receipt'
import { recentAddress, sameAddressResult, validationKey } from './validation-reuse'
import { currentValidation, issuePage, issuePageSize, issueReport, validationId, validationSummary } from './validation-summary'
import { evaluateOwnedFinishedJob, extractValidationJobId } from './validation-job'
import { sameCheck, validationInput, wizardReceipt } from './wizard-validation'
import { noCache } from './history-page'

const guid = z.string().uuid()
const sourceRow = z.object({
  id: z.string().min(1), first_name: z.string(), last_name: z.string(),
  address_line_1: z.string(), address_line_2: z.string(), city: z.string(),
  state: z.string(), zip: z.string(), email: z.string(), phone: z.string(), company: z.string(),
})
const sourceRows = z.array(sourceRow.strict()).min(1).max(MAX_ROWS)
const results = z.array(sourceRow.extend({
  is_deliverable: z.boolean(), was_standardized: z.boolean(),
  validation_errors: z.array(z.string()).nullish(),
})).min(1).max(MAX_ROWS)
const request = z.object({
  view: z.enum(['summary', 'issues']),
  page: issuePage.optional(),
  selection: uploadSchema.extend({ columnMapping: uploadSchema.shape.columnMapping.strict() }),
}).strict()

const failure = (status: number, error: string) => NextResponse.json({ error }, { status, headers: noCache })
const changed = () => failure(409, 'These results no longer match this mailing. Review the list and check again.')
const absent = () => failure(404, 'Address check not found.')
const unavailable = () => failure(503, 'We could not confirm this address check. Review the original job before starting another.')

type Client = typeof import('@/utils/supabase/service').createClient
type ReviewOptions = {
  status?: boolean
  designer?: boolean
  selection?: z.infer<typeof request>['selection']
  settings?: Readonly<Record<string, string | undefined>>
  clock?: () => number
}

// Keep raw job data inside this module. Every projection checks owner,
// freshness and the current mailing, including changes during a read.
async function verifiedJob(req: Request, owner: string, jobId: string, client: Client, options: ReviewOptions) {
  if (!validationId.safeParse(jobId).success) return failure(400, 'Check the address job reference.')
  const mode = validationMode(options.settings ?? process.env)
  const clock = options.clock ?? Date.now
  if (!mode || req.signal.aborted) return unavailable()
  try {
    const db = client()
    const load = () => db.from('accuzip_validation_jobs')
      .select('id,user_id,status,total_records,deliverable_count,undeliverable_count,column_mapping,completed_at,records_data,validated_records')
      .eq('id', jobId).eq('user_id', owner).maybeSingle()
    const { data: job, error } = await load()
    if (error) return unavailable()
    if (!job || job.id !== jobId || job.user_id !== owner) return absent()
    if (job.status !== 'completed') {
      if (options.status && ['pending', 'processing', 'error'].includes(job.status)) {
        // A known job is a reason to wait or reconcile. Never report a count
        // of zero from a missing result or return a stored diagnostic.
        return NextResponse.json({
          jobId, status: job.status, reviewRequired: true,
          error: job.status === 'error' ? 'Check the original job before starting another.' : null,
        }, { headers: noCache })
      }
      return failure(409, 'Check the unfinished job before starting another.')
    }
    const meta = job.column_mapping
    const summary = validationSummary.safeParse({
      jobId, status: job.status, validationMode: meta?.validationMode, totalRecords: job.total_records,
      deliverableRecords: job.deliverable_count, undeliverableRecords: job.undeliverable_count,
      validatedAt: job.completed_at, reused: meta?.reusedFrom != null,
    })
    if (!summary.success || mode !== summary.data.validationMode || !currentValidation(summary.data, clock())) {
      return changed()
    }
    const receipt = summary.data
    const mapping = uploadSchema.shape.columnMapping.safeParse(meta)
    const source = sourceRows.safeParse(job.records_data)
    const checked = results.safeParse(job.validated_records)
    if (!mapping.success || !source.success || !checked.success ||
        source.data.length !== receipt.totalRecords || checked.data.length !== receipt.totalRecords ||
        new Set(source.data.map(r => r.id.toLowerCase())).size !== receipt.totalRecords ||
        !isDeepStrictEqual(source.data, checked.data.map(r => sourceRow.parse(r)))) return changed()
    const listId = meta.mailingListId
    if (listId !== null && !guid.safeParse(listId).success) return changed()
    const selection = options.selection ?? (listId ? {
      columnMapping: mapping.data,
      listData: { source: 'saved_list' as const, mailingListId: listId, expectedCount: receipt.totalRecords },
    } : null)
    if (selection && !isDeepStrictEqual(selection.columnMapping, mapping.data)) return changed()
    // The old GET endpoint can inspect a job. Only POST can demonstrate that
    // a supplied manual selection still matches a saved draft.
    let original: AccuzipRecord[] = source.data
    if (selection) {
      const active = await validationSelection(db, owner, selection, options.designer ? 'designer' : 'mailing')
      if ('error' in active || !sameSavedInput(job, active, selection.columnMapping)) return changed()
      // Use intake field order, independent of JSONB storage order.
      original = active.records
    }
    if (mode === 'live') {
      const { fingerprint } = validationKey(owner, listId, original, clock())
      if (fingerprint !== meta.fingerprint) return changed()
      if (receipt.totalRecords === 1) {
        const latest = await recentAddress(db, owner, source.data[0], clock())
        if (!sameAddressResult(latest, meta.reusedFrom, job.completed_at, job.validated_records[0])) return changed()
      } else if (receipt.reused || await validationReceipt(db, owner, fingerprint).pending()) {
        return changed()
      }
    }
    const excluded = await validationExclusionIssue(db, owner, source.data, {
      mode, rows: job.validated_records, deliverable: receipt.deliverableRecords,
    })
    if (excluded) return failure(409, excluded)
    if (listId && selection) {
      // The list may have changed while checking the original receipt or
      // exclusions. Withhold even an earlier page on any source change.
      const latest = await validationSelection(db, owner, selection, options.designer ? 'designer' : 'mailing')
      if ('error' in latest || !sameSavedInput(job, latest, selection.columnMapping)) return changed()
    }
    if (options.designer) {
      const latest = await load()
      if (latest.error) return unavailable()
      if (!isDeepStrictEqual(latest.data, job)) return changed()
    }
    if (req.signal.aborted || !currentValidation(receipt, clock())) return changed()
    return { job, receipt, rows: checked.data }
  } catch {
    return unavailable()
  }
}

// Read existing evidence only. Never reserve a new job, refresh its timestamp
// or complete an interrupted receipt while inspecting saved results.
export async function reviewValidation(
  req: Request, owner: string, jobId: string,
  client: Client,
  settings: Readonly<Record<string, string | undefined>> = process.env,
  clock = Date.now,
) {
  if (!validationId.safeParse(jobId).success) return failure(400, 'Check the address job reference.')
  const input = req.method === 'POST' ? request.safeParse(await req.json().catch(() => null)) : null
  if (input && !input.success) return failure(400, 'Check the mailing list and columns.')
  const query = new URL(req.url).searchParams
  if (input?.data.view === 'summary' && input.data.page !== undefined) return failure(400, 'Check the requested page.')
  const page = input?.data.page ?? (input ? 1 : Number(query.get('page') ?? 1))
  if (!issuePage.safeParse(page).success || query.getAll('page').length > (input ? 0 : 1)) {
    return failure(400, 'Check the requested page.')
  }
  const checked = await verifiedJob(req, owner, jobId, client, { selection: input?.data.selection, settings, clock })
  if (checked instanceof NextResponse) return checked
  const { receipt, rows } = checked
  if (input?.data.view === 'summary') return NextResponse.json(receipt, { headers: noCache })
  // Keep only the requested page of rejected addresses in the response.
  // Recheck the original result and source on each page, including Back.
  const first = (page - 1) * issuePageSize
  let rejected = 0
  const records = []
  for (const [i, r] of rows.entries()) {
    if (r.is_deliverable || rejected++ < first) continue
    records.push({
      id: r.id, position: i + 1, is_deliverable: false, validation_errors: ['Review the address before mailing.'],
      address_line_1: r.address_line_1, address_line_2: r.address_line_2, city: r.city, state: r.state, zip: r.zip,
    })
    if (records.length === issuePageSize) break
  }
  const report = issueReport.safeParse({ orderId: jobId, receipt, page, records })
  if (!report.success) return changed()
  return NextResponse.json(report.data, { headers: noCache })
}

export async function reviewStatus(req: Request, owner: string, jobId: string, client: Client) {
  const checked = await verifiedJob(req, owner, jobId, client, { status: true })
  if (checked instanceof NextResponse) return checked
  const { receipt } = checked
  if (receipt.validationMode !== 'live') {
    return failure(409, 'This local check did not verify the addresses.')
  }
  return NextResponse.json({
    jobId, status: receipt.status, totalRecords: receipt.totalRecords, processed: receipt.totalRecords,
    deliverableCount: receipt.deliverableRecords, undeliverableCount: receipt.undeliverableRecords,
    completedAt: receipt.validatedAt, error: null,
  }, { headers: noCache })
}

// A designer selection is meaningful only for this saved wizard revision.
// A held review or an old ID by itself cannot choose a recipient.
export async function verifiedSampleRows(
  req: Request, owner: string, jobId: string, db: ReturnType<Client>, state: Record<string, unknown>,
) {
  const receipt = wizardReceipt(state)
  const selection = validationInput(state)
  if (!selection || !receipt || receipt.jobId !== jobId || extractValidationJobId(state) !== jobId) {
    return changed()
  }
  const checked = await verifiedJob(req, owner, jobId, () => db, { selection, designer: true })
  if (checked instanceof NextResponse) return checked
  if (!sameCheck(receipt, checked.receipt)) return changed()
  const result = evaluateOwnedFinishedJob(checked.job, owner)
  return result.ok ? result.recipients : changed()
}
