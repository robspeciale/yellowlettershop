import { NextResponse } from 'next/server'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { validationReceipt } from './validation-receipt'
import { addressFile, BatchInputError, ProviderError } from '@/lib/api/accuzip/direct-mail'
import { assembleBatch } from '@/lib/orders/accuzip-processor'
import { providerAvailable, validationMode } from '@/lib/orders/accuzip-mode'
import { previousSubmission, recentAddress, recentColumns, sameAddressResult, sinceValidation, validationKey } from '@/lib/orders/validation-reuse'
import { uploadSchema } from '@/lib/orders/accuzip-intake'
import { sameSavedInput, validationSelection } from './validation-selection'
import { validationExclusionIssue } from './validation-exclusions'
import { noCache } from './history-page'

const guid = z.string().uuid()
const hold = (error: string) => NextResponse.json({ error }, { status: 409, headers: noCache })
const busy = () => NextResponse.json({
  error: 'A check for this list is unresolved. Check the existing job before trying again.',
}, { status: 409 })

export async function handleValidationRequest(
  req: Request, userId: string, createClient: typeof import('@/utils/supabase/service').createClient,
  batchValidateRecords: typeof import('@/lib/api/accuzip/validation').batchValidateRecords,
  settings: Readonly<Record<string, string | undefined>> = process.env,
  allowsBatch = providerAvailable
) {
  const request = uploadSchema.safeParse(await req.json().catch(() => null))
  if (!request.success) return NextResponse.json({ error: 'Invalid list or mapping' }, { status: 400 })
  const mode = validationMode(settings)
  if (!mode) return NextResponse.json({ error: 'Address validation is unavailable.' }, { status: 503 })

  const { columnMapping } = request.data
  const supabase = createClient()
  let jobId: string | undefined
  try {
    const selection = await validationSelection(supabase, userId, request.data)
    if ('error' in selection) return NextResponse.json({ error: selection.error }, { status: selection.status, headers: noCache })
    const { records, mailingListId } = selection
    const current = async () => !mailingListId ||
      isDeepStrictEqual(selection, await validationSelection(supabase, userId, request.data))
    const changed = () => hold('This list or mapping changed. Review the original address check before continuing.')
    const now = Date.now()
    const key = mode === 'live' ? validationKey(userId, mailingListId, records, now) : null
    const single = records.length === 1
    const receipt = key && !single ? validationReceipt(supabase, userId, key.fingerprint) : null
    const prior = await receipt?.pending()
    if (prior && (prior.stage !== 'confirmed' || !guid.safeParse(prior.provider_job).success ||
        !(Date.parse(prior.created_at) > now - 86_400_000 && Date.parse(prior.created_at) <= now))) return busy()
    const excluded = await validationExclusionIssue(supabase, userId, records)
    if (excluded) return hold(excluded)
    let cached: Awaited<ReturnType<typeof recentAddress>> = null
    if (key) {
      const lookup = <Columns extends string>(columns: Columns) => supabase.from('accuzip_validation_jobs').select(columns)
        .eq('user_id', userId).eq('column_mapping->>validationMode', 'live')
        .eq('column_mapping->>fingerprint', key.fingerprint).gte('created_at', sinceValidation(now))
        .order('created_at', { ascending: false }).limit(1).maybeSingle()
      const { data: previous, error } = await lookup(`${recentColumns},validated_records,records_data` as const)
      if (error) throw error
      const match = previous && previousSubmission(previous, userId, key.fingerprint, records.length, now)
      if (match === 'pending') return busy()
      // Identical values can be mapped from different columns. A fingerprint
      // match alone cannot authorize a different mapping or a changed list.
      if (match && previous && !sameSavedInput(previous, selection, columnMapping)) return changed()
      if (single) {
        cached = await recentAddress(supabase, userId, records[0], now)
        if (cached) {
          const issue = await validationExclusionIssue(supabase, userId, records, {
            mode, rows: assembleBatch(records, [cached.verdict]).validatedRecords, deliverable: 1,
          })
          if (issue) return hold(issue)
          if (match && previous && Array.isArray(previous.validated_records) && previous.validated_records.length === 1 &&
              sameAddressResult(cached, previous.column_mapping?.reusedFrom, previous.completed_at,
                previous.validated_records[0])) return await current() ? NextResponse.json(match) : changed()
        }
      } else if (match && previous) {
        const saved = { mode, rows: previous.validated_records, deliverable: match.deliverableRecords } as const
        const issue = await validationExclusionIssue(supabase, userId, records, saved)
        if (issue) return hold(issue)
        // A failure after saving the results may leave only the private receipt unfinished.
        if (prior) {
          if (prior.job_id !== match.jobId) return busy()
          await receipt!.complete(prior.job_id, prior.provider_job!)
          const latest = await validationExclusionIssue(supabase, userId, records, saved)
          if (latest) return hold(latest)
        }
        return await current() ? NextResponse.json(match) : changed()
      }
      if (!cached && !allowsBatch(records.length, settings)) {
        const error = records.length === 1
          ? 'We only check new addresses in batches of two or more. Save this draft or use a recently verified address.'
          : settings.ACCUZIP_CACHE_ONLY === 'true' ? 'This list has no recent verification. New checks are turned off.'
            : 'List verification is unavailable. Save your draft and try again later.'
        return NextResponse.json({ error }, { status: 503 })
      }
    }

    if (receipt) {
      if (records.some(r => !r.address_line_1.trim() || !r.city.trim() ||
          !/^[a-z]{2}$/i.test(r.state) || !/^\d{5}(-\d{4})?$/.test(r.zip))) {
        return NextResponse.json({ error: 'Complete every address before validation.' }, { status: 400 })
      }
      addressFile(records.map(r => ({ ...r })))
    }
    if (!await current()) return changed()
    if (prior) {
      const existing = await supabase.from('accuzip_validation_jobs').select('id,status,created_at,column_mapping,records_data')
        .eq('user_id', userId).eq('id', prior.job_id).eq('total_records', records.length)
        .eq('column_mapping->>validationMode', 'live').eq('column_mapping->>fingerprint', key!.fingerprint).single()
      const original = existing.data
      if (existing.error || !original || !['processing', 'error'].includes(original.status) ||
          !sameSavedInput(original, selection, columnMapping) ||
          !(Date.parse(original.created_at) > now - 86_400_000 && Date.parse(original.created_at) <= now)) return busy()
      jobId = prior.job_id
    } else {
      const { data: job, error: jobError } = await supabase.from('accuzip_validation_jobs')
        .insert({
          ...(key ? { id: key.id } : {}),
          user_id: userId, status: 'processing', total_records: records.length, records_data: records,
          column_mapping: {
            ...columnMapping, validationMode: mode, mailingListId,
            fingerprint: key?.fingerprint, reusedFrom: cached?.source,
          },
        }).select('id').single()
      if (jobError?.code === '23505') return busy()
      if (jobError || !job) throw new Error('Cannot start address validation')
      jobId = job.id
      if (receipt) await receipt.reserve(job.id)
    }

    // Await completion so serverless runtimes cannot suspend work after returning a response.
    if (!jobId) throw new ProviderError('receipt')
    const verdicts = cached ? [cached.verdict] : mode === 'live'
      ? await batchValidateRecords(records.map(record => ({ ...record })), 'address',
        receipt?.report(jobId), prior?.provider_job ?? undefined)
      : records.map(record => ({ recordId: record.id, valid: true }))
    const result = assembleBatch(records, verdicts)
    const validatedAt = cached?.validatedAt ?? (prior ? prior.created_at : new Date().toISOString())
    const { error: saveError } = await supabase.from('accuzip_validation_jobs')
      .update({
        status: 'completed',
        validated_records: result.validatedRecords, error_message: null,
        deliverable_count: result.deliverableCount,
        undeliverable_count: result.undeliverableCount,
        completed_at: validatedAt,
      }).eq('id', jobId).eq('user_id', userId).neq('status', 'completed').select('id').single()
    if (saveError) throw saveError
    const completedId = jobId
    jobId = undefined // Terminal. Never attempt an error write if receipt or eligibility review fails.
    if (receipt) await receipt.complete(completedId)
    // Keep the actual outcome if a later exclusion or lookup failure means
    // the customer cannot use it. A retry must not repeat the operation.
    const issue = await validationExclusionIssue(supabase, userId, records, {
      mode, rows: result.validatedRecords, deliverable: result.deliverableCount,
    })
    if (issue) return hold(issue)
    if (!await current()) return changed()
    return NextResponse.json({
      jobId: completedId, totalRecords: records.length, status: 'completed', validationMode: mode, validatedAt,
      deliverableRecords: result.deliverableCount, undeliverableRecords: result.undeliverableCount,
      reused: Boolean(cached),
    })
  } catch (failure) {
    const errorMessage = failure instanceof BatchInputError ? failure.message :
      'Address validation did not finish. Check the job before starting another validation.'
    if (jobId) {
      const { error } = await supabase.from('accuzip_validation_jobs')
        .update({ status: 'error', error_message: errorMessage })
        .eq('id', jobId).eq('user_id', userId).neq('status', 'completed')
      if (error) console.error('Unable to record validation failure')
    }
    if (failure instanceof ProviderError) {
      console.error('Address validation failed', jobId, failure.phase, failure.status)
      if (failure.status === 409 && failure.phase === 'upload') {
        return NextResponse.json({ error: 'Too many address checks. Wait one minute before trying again.' },
          { status: 429, headers: { 'Retry-After': '60' } })
      }
    }
    return NextResponse.json({ error: errorMessage }, { status: failure instanceof BatchInputError ? 400 : 503 })
  }
}
