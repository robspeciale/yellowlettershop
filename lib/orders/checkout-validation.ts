import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { CheckoutError } from './checkout-errors'
import { CheckoutSourceRecordSchema, MAX_CHECKOUT_RECORDS, sourceDigest } from './checkout-records'
import { loadCheckoutSource } from './checkout-source'
import { CheckoutRecipientSchema, type CheckoutRecipient } from './checkout-snapshot'
import type { resolveCheckoutInput } from './checkout-input'

const ValidatedRecordSchema = CheckoutSourceRecordSchema.extend({
  is_deliverable: z.boolean(),
  standardized_address: z.object({
    address_line_1: z.string(),
    address_line_2: z.string(),
    city: z.string(),
    state: z.string(),
    zip: z.string(),
  }),
})

const JobSchema = z.object({
  id: z.string().uuid(),
  user_id: z.string().uuid(),
  checkout_version: z.literal(1),
  status: z.literal('completed'),
  source_kind: z.enum(['saved_list', 'inline']),
  source_list_id: z.string().uuid().nullable(),
  source_digest: z.string().regex(/^[0-9a-f]{64}$/),
  validation_mode: z.enum(['live', 'skipped_dev']),
  column_mapping: z.unknown(),
  total_records: z.number().int().min(1).max(MAX_CHECKOUT_RECORDS),
  records_data: z.array(CheckoutSourceRecordSchema).min(1).max(MAX_CHECKOUT_RECORDS),
  validated_records: z.array(ValidatedRecordSchema).min(1).max(MAX_CHECKOUT_RECORDS),
})

const JOB_COLUMNS = 'id, user_id, checkout_version, status, source_kind, source_list_id, ' +
  'source_digest, validation_mode, column_mapping, total_records, records_data, validated_records'

export async function loadVerifiedRecipients(
  supabase: SupabaseClient,
  userId: string,
  input: ReturnType<typeof resolveCheckoutInput>,
) {
  const { data, error } = await supabase.from('accuzip_validation_jobs')
    .select(JOB_COLUMNS).eq('id', input.validationJobId).eq('user_id', userId).maybeSingle()
  if (error) throw new CheckoutError(503, 'Address validation could not be checked. Try again later.')
  const parsed = JobSchema.safeParse(data)
  if (!parsed.success) {
    throw new CheckoutError(409, 'Run address validation again before checkout.')
  }
  const job = parsed.data
  if (job.user_id !== userId || job.id !== input.validationJobId) {
    throw new CheckoutError(403, 'Address validation does not belong to this account.')
  }
  if (process.env.NODE_ENV === 'production' && job.validation_mode !== 'live') {
    throw new CheckoutError(409, 'Live address validation is required before checkout.')
  }
  const source = await loadCheckoutSource(supabase, userId, input.selection, job.column_mapping)
  if (source.kind !== job.source_kind || source.listId !== job.source_list_id ||
      source.digest !== job.source_digest || source.records.length !== job.total_records ||
      job.records_data.length !== job.total_records || job.validated_records.length !== job.total_records ||
      sourceDigest(job.records_data) !== job.source_digest ||
      sourceDigest(job.validated_records) !== job.source_digest) {
    throw new CheckoutError(409, 'The address list changed. Run address validation again.')
  }
  // Count verdicts on protected records, not any browser or stored summary count.
  const recipients: CheckoutRecipient[] = []
  for (const record of job.validated_records) {
    if (!record.is_deliverable) continue
    const address = record.standardized_address
    const recipient = CheckoutRecipientSchema.safeParse({
      first_name: record.first_name,
      last_name: record.last_name,
      address_line_1: address.address_line_1,
      address_line_2: address.address_line_2,
      city: address.city,
      state: address.state,
      zip_code: address.zip,
      company: record.company,
      email: record.email,
      phone: record.phone,
    })
    if (!recipient.success) throw new CheckoutError(409, 'Validated addresses are incomplete. Validate them again.')
    recipients.push(recipient.data)
  }
  if (!recipients.length) throw new CheckoutError(400, 'The order has no deliverable addresses.')
  return { recipients, source, validationJobId: job.id, totalRecords: job.total_records }
}
