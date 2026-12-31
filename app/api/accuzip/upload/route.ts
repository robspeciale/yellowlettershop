import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { withAuth } from '@/lib/auth/middleware'
import { createClient } from '@/utils/supabase/service'
import { batchValidateRecords } from '@/lib/api/accuzip/validation'
import { buildValidationResults } from '@/lib/orders/accuzip-processor'
import { CheckoutError } from '@/lib/orders/checkout-errors'
import {
  CheckoutColumnMappingSchema, MAX_CHECKOUT_RECORDS, type CheckoutSourceRecord,
} from '@/lib/orders/checkout-records'
import { loadCheckoutSource } from '@/lib/orders/checkout-source'

// Match the validation client's module-time configuration. A skip is never live.
const accuzipConfigured = Boolean(process.env.ACCUZIP_API_KEY)
const devSkipAllowed = (): boolean =>
  process.env.NODE_ENV !== 'production' || process.env.ACCUZIP_SKIP_VALIDATION === 'true'

const UploadRequestSchema = z.object({
  columnMapping: CheckoutColumnMappingSchema,
  listData: z.object({
    source: z.enum(['upload', 'list_builder', 'saved_list']),
    uploadedFileId: z.string().optional(),
    mailingListId: z.string().uuid().optional(),
    listBuilderId: z.string().optional(),
    records: z.array(z.record(z.unknown())).max(MAX_CHECKOUT_RECORDS).optional(),
    selectedRecords: z.array(z.string()).optional(),
  })
})

export const POST = withAuth(async (req: NextRequest, { userId }) => {
  try {
    const body = await req.json()
    const validatedData = UploadRequestSchema.parse(body)
    
    const supabase = createClient()
    
    const listData = validatedData.listData
    if (!listData.mailingListId && (listData.source === 'upload' || listData.uploadedFileId)) {
      throw new CheckoutError(400, 'Save the complete uploaded list before address validation.')
    }
    if (listData.source === 'saved_list' && !listData.mailingListId) {
      throw new CheckoutError(400, 'Mailing list ID is required.')
    }
    const source = await loadCheckoutSource(supabase, userId, {
      selectedListId: listData.mailingListId,
      manualRecords: listData.records,
      selectedRecords: listData.selectedRecords,
    }, validatedData.columnMapping)
    const accuzipRecords = source.records
    const validationMode = accuzipConfigured ? 'live' : 'skipped_dev'
    if (!accuzipConfigured && !devSkipAllowed()) {
      throw new CheckoutError(503, 'Address validation is unavailable. Contact support.')
    }
    
    // Create validation job record
    const { data: validationJob, error: jobError } = await supabase
      .from('accuzip_validation_jobs')
      .insert({
        user_id: userId,
        status: 'pending',
        total_records: accuzipRecords.length,
        records_data: accuzipRecords,
        column_mapping: validatedData.columnMapping,
        checkout_version: 1,
        source_kind: source.kind,
        source_list_id: source.listId,
        source_digest: source.digest,
        validation_mode: validationMode,
        created_at: new Date().toISOString()
      })
      .select()
      .single()
    
    if (jobError || !validationJob || typeof validationJob.id !== 'string') {
      throw new CheckoutError(500, 'Failed to create validation job.')
    }

    void processAccuZipValidation(validationJob.id, accuzipRecords, supabase).catch(() => {
      console.error('AccuZip validation status could not be saved.')
    })

    return NextResponse.json({
      jobId: validationJob.id,
      totalRecords: accuzipRecords.length,
      status: 'pending',
      validationMode
    })
    
  } catch (error) {
    if (error instanceof CheckoutError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid request data', details: error.issues.map(issue => ({ code: issue.code })) },
        { status: 400 }
      )
    }
    
    if (error instanceof SyntaxError) return NextResponse.json({ error: 'Invalid request data' }, { status: 400 })
    console.error('AccuZip upload failed.')
    return NextResponse.json({ error: 'Upload failed' }, { status: 500 })
  }
})

// Validate the job's records against the real AccuZip client. Without an API
// key this runs only when skipping is allowed, and the job remains skipped_dev.
async function processAccuZipValidation(
  jobId: string,
  records: CheckoutSourceRecord[],
  supabase: ReturnType<typeof createClient>
) {
  try {
    const { error: processingError } = await supabase
      .from('accuzip_validation_jobs')
      .update({ status: 'processing' })
      .eq('id', jobId)
    if (processingError) throw new Error('Failed to start validation job.')

    const recordsForValidation = records.map(
      (record): { id: string; [key: string]: unknown } => ({ ...record })
    )
    const verdicts = await batchValidateRecords(recordsForValidation, 'address')
    const expectedIds = new Set(records.map(record => record.id))
    const byId = new Map<string, typeof verdicts[number]>()
    for (const verdict of verdicts) {
      if (!expectedIds.has(verdict.recordId) || byId.has(verdict.recordId)) {
        throw new Error('Validation returned invalid record IDs.')
      }
      byId.set(verdict.recordId, verdict)
    }

    const { validatedRecords, deliverableCount, undeliverableCount } = buildValidationResults(
      records,
      (record) => {
        const v = byId.get(String(record.id))
        return v
          ? { valid: v.valid, errors: v.errors }
          : { valid: false, errors: ['No validation verdict returned'] }
      }
    )

    const { error: completedError } = await supabase
      .from('accuzip_validation_jobs')
      .update({
        status: 'completed',
        validated_records: validatedRecords,
        deliverable_count: deliverableCount,
        undeliverable_count: undeliverableCount,
        completed_at: new Date().toISOString()
      })
      .eq('id', jobId)
    if (completedError) throw new Error('Failed to complete validation job.')
  } catch {
    console.error('AccuZip validation processing failed.')
    const { error: statusError } = await supabase
      .from('accuzip_validation_jobs')
      .update({
        status: 'error',
        error_message: 'Address validation failed. Please validate the source again.'
      })
      .eq('id', jobId)
    if (statusError) throw new Error('Failed to save validation error status.')
  }
}
