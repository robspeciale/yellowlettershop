import type { CheckoutQuote } from '../../lib/orders/checkout-quote'
import { normalizeInlineRecords, normalizeSavedListRecord, sourceDigest } from '../../lib/orders/checkout-records'
import { createCheckoutSnapshot } from '../../lib/orders/checkout-snapshot'
import { DEFAULT_PRICING, calculatePricing } from '../../lib/orders/pricing'
import { toPricingBreakdown } from '../../lib/orders/pricing-breakdown'
import type { QueryPlan } from './checkout-fakes'

export const USER_ID = '10000000-0000-4000-8000-000000000001'
export const OTHER_USER_ID = '10000000-0000-4000-8000-000000000002'
export const LIST_ID = '20000000-0000-4000-8000-000000000001'
export const JOB_ID = '30000000-0000-4000-8000-000000000001'
export const ORDER_ID = '40000000-0000-4000-8000-000000000001'
export const PAYMENT_ID = 'pi_test_checkout'
export const CUSTOMER_ID = 'cus_test_checkout'
export const NOW = Date.parse('2026-08-30T12:00:00Z')

const JOB_COLUMNS = 'id, user_id, checkout_version, status, source_kind, source_list_id, ' +
  'source_digest, validation_mode, column_mapping, total_records, records_data, validated_records'
const SOURCE_COLUMNS = 'id, address_line1, address_line2, city, state, zip_code, ' +
  'first_name, last_name, email, phone, additional_data'

export const mailingOptions = {
  serviceLevel: 'full_service' as const,
  mailPieceFormat: 'postcard_4x6' as const,
  paperStock: 'standard_14pt' as const,
  finish: 'matte' as const,
  includePostage: true,
  postageType: 'first_class_forever' as const,
}

const columnMapping = {
  firstName: 'first_name', lastName: 'last_name', address: 'address_line_1',
  address2: 'address_line_2', city: 'city', state: 'state', zipCode: 'zip_code',
  email: 'email', phone: 'phone', company: 'company',
}

export interface CheckoutFixture {
  state: Record<string, unknown>
  job: Record<string, unknown>
  quote: CheckoutQuote
  plans: QueryPlan[]
}

export function jobPlan(job: unknown): QueryPlan {
  return {
    table: 'accuzip_validation_jobs',
    operations: [
      { method: 'select', args: [JOB_COLUMNS] },
      { method: 'eq', args: ['id', JOB_ID] },
      { method: 'eq', args: ['user_id', USER_ID] },
      { method: 'maybeSingle', args: [] },
    ],
    result: { data: job, error: null },
  }
}

export function pricingPlan(printingCents?: number): QueryPlan {
  return {
    table: 'pricing_config',
    operations: [
      { method: 'select', args: ['category, key, unit_amount, tier_config, metadata, is_active'] },
      { method: 'eq', args: ['is_active', true] },
    ],
    result: {
      data: printingCents === undefined ? [] : [{
        category: 'mail_piece', key: 'postcard_4x6', unit_amount: printingCents,
        tier_config: null, metadata: null, is_active: true,
      }],
      error: null,
    },
  }
}

export function listAccessPlan(owner = USER_ID, teamId: string | null = null): QueryPlan {
  return {
    table: 'mailing_lists',
    operations: [
      { method: 'select', args: ['id, created_by, team_id'] },
      { method: 'eq', args: ['id', LIST_ID] },
      { method: 'maybeSingle', args: [] },
    ],
    result: { data: { id: LIST_ID, created_by: owner, team_id: teamId }, error: null },
  }
}

function countPlan(count: number): QueryPlan {
  return {
    table: 'mailing_list_records',
    operations: [
      { method: 'select', args: ['id', { count: 'exact', head: true }] },
      { method: 'eq', args: ['mailing_list_id', LIST_ID] },
    ],
    result: { data: null, error: null, count },
  }
}

export function checkoutFixture(options: {
  savedList?: boolean; printingCents?: number; deliverableCount?: number
} = {}): CheckoutFixture {
  const inlineRows = Array.from({ length: 3 }, (_, index) => ({
    id: `browser-id-${index}`, first_name: `Recipient ${index}`, last_name: 'Test',
    address_line_1: `${index + 1} Example Street`, address_line_2: '', city: 'Example City',
    state: 'NY', zip_code: '10001', company: '', email: '', phone: '',
  }))
  const savedRows = inlineRows.map((row, index) => ({
    id: `50000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
    first_name: row.first_name, last_name: row.last_name,
    address_line1: row.address_line_1, address_line2: '', city: row.city,
    state: row.state, zip_code: row.zip_code, email: '', phone: '', additional_data: {},
  }))
  const source = options.savedList
    ? savedRows.map(normalizeSavedListRecord)
    : normalizeInlineRecords(inlineRows, columnMapping)
  const deliverableCount = options.deliverableCount ?? 2
  const validated = source.map((record, index) => ({
    ...record,
    is_deliverable: index < deliverableCount,
    standardized_address: {
      address_line_1: record.address_line_1.toUpperCase(), address_line_2: '',
      city: record.city.toUpperCase(), state: record.state, zip: record.zip,
    },
  }))
  const recipients = validated.filter(row => row.is_deliverable).map(row => ({
    first_name: row.first_name, last_name: row.last_name,
    address_line_1: row.standardized_address.address_line_1, address_line_2: '',
    city: row.standardized_address.city, state: row.state, zip_code: row.zip,
    company: row.company, email: row.email, phone: row.phone,
  }))
  const job: Record<string, unknown> = {
    id: JOB_ID, user_id: USER_ID, checkout_version: 1, status: 'completed',
    source_kind: options.savedList ? 'saved_list' : 'inline',
    source_list_id: options.savedList ? LIST_ID : null,
    source_digest: sourceDigest(source), validation_mode: 'live', column_mapping: columnMapping,
    total_records: source.length, records_data: source, validated_records: validated,
    deliverable_count: 1,
  }
  const config = {
    ...DEFAULT_PRICING,
    printing: { ...DEFAULT_PRICING.printing, postcard_4x6: options.printingCents ?? 45 },
  }
  const price = calculatePricing(mailingOptions, recipients.length, config)
  const quote: CheckoutQuote = {
    snapshot: createCheckoutSnapshot({
      version: 1, userId: USER_ID, validationJobId: JOB_ID,
      sourceKind: options.savedList ? 'saved_list' : 'inline',
      sourceListId: options.savedList ? LIST_ID : null, sourceDigest: sourceDigest(source),
      recordCount: recipients.length, amountCents: Math.round(price.total * 100), currency: 'usd',
      mailingOptions, recipients,
    }),
    pricing: toPricingBreakdown(price),
    totalRecords: source.length,
  }
  const plans = [jobPlan(job)]
  if (options.savedList) {
    plans.push(listAccessPlan(), countPlan(source.length), {
      table: 'mailing_list_records',
      operations: [
        { method: 'select', args: [SOURCE_COLUMNS] },
        { method: 'eq', args: ['mailing_list_id', LIST_ID] },
        { method: 'order', args: ['id', { ascending: true }] },
        { method: 'limit', args: [1000] },
      ],
      result: { data: savedRows, error: null },
    }, countPlan(source.length))
  }
  plans.push(pricingPlan(options.printingCents))
  return {
    state: {
      mailingOptions: { ...mailingOptions },
      dataAndMapping: { listData: options.savedList
        ? { selectedListId: LIST_ID, manualRecords: inlineRows.slice(0, 1), totalRecords: 1 }
        : { manualRecords: inlineRows, totalRecords: 1 } },
      addressValidation: { orderId: JOB_ID, totalRecords: 1, deliverableRecords: 1 },
      accuzipValidation: { orderId: JOB_ID, totalRecords: 1, deliverableRecords: 1 },
      pricing: structuredClone(quote.pricing),
      payment: { paymentIntentId: PAYMENT_ID, amount: 0.01 },
    },
    job, quote, plans,
  }
}
