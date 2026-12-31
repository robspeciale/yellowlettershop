import { createHash } from 'node:crypto'
import { z } from 'zod'
import type { AccuzipRecord } from './accuzip-processor'
import { CheckoutError } from './checkout-errors'

export const MAX_CHECKOUT_RECORDS = 100_000
const TextSchema = z.string().trim().max(1024).refine(value => !value.includes('\0'))

export interface CheckoutSourceRecord extends AccuzipRecord {
  company: string
}

export const CheckoutSourceRecordSchema = z.object({
  id: z.string().min(1).max(128),
  address_line_1: TextSchema,
  address_line_2: TextSchema,
  city: TextSchema,
  state: TextSchema,
  zip: TextSchema,
  first_name: TextSchema,
  last_name: TextSchema,
  email: TextSchema,
  phone: TextSchema,
  company: TextSchema.default(''),
})

const ColumnSchema = z.string().max(255)
export const CheckoutColumnMappingSchema = z.object({
  firstName: ColumnSchema.optional(),
  lastName: ColumnSchema.optional(),
  address: ColumnSchema,
  address2: ColumnSchema.optional(),
  city: ColumnSchema,
  state: ColumnSchema,
  zipCode: ColumnSchema,
  email: ColumnSchema.optional(),
  phone: ColumnSchema.optional(),
  company: ColumnSchema.optional(),
})

const SOURCE_FIELDS = [
  'id', 'address_line_1', 'address_line_2', 'city', 'state', 'zip',
  'first_name', 'last_name', 'email', 'phone', 'company',
] as const

/** Only canonical source fields affect the digest, never JSON property order. */
export function sourceDigest(records: readonly CheckoutSourceRecord[]): string {
  const hash = createHash('sha256').update('checkout-source-v1\n')
  for (const record of records) {
    hash.update(JSON.stringify(SOURCE_FIELDS.map(field => record[field] ?? '')))
    hash.update('\n')
  }
  return hash.digest('hex')
}

function objectRecord(value: unknown): Record<string, unknown> {
  const parsed = z.record(z.unknown()).safeParse(value)
  if (!parsed.success) throw new CheckoutError(400, 'Source contains an invalid record.')
  return parsed.data
}

function field(record: Record<string, unknown>, key: string | undefined): string {
  if (!key || !Object.prototype.hasOwnProperty.call(record, key)) return ''
  const value = record[key]
  if (value == null) return ''
  if (typeof value !== 'string' && (typeof value !== 'number' || !Number.isFinite(value))) {
    throw new CheckoutError(400, 'Source contains an invalid field value.')
  }
  const parsed = TextSchema.safeParse(String(value))
  if (!parsed.success) throw new CheckoutError(400, 'Source contains an invalid field value.')
  return parsed.data
}

export function normalizeInlineRecords(
  records: Record<string, unknown>[],
  columnMapping: unknown
): CheckoutSourceRecord[] {
  if (!Array.isArray(records) || records.length === 0) {
    throw new CheckoutError(400, 'Complete manual records are required for checkout.')
  }
  if (records.length > MAX_CHECKOUT_RECORDS) {
    throw new CheckoutError(413, 'Source exceeds the checkout record limit.')
  }
  const parsed = CheckoutColumnMappingSchema.safeParse(columnMapping)
  if (!parsed.success || ['address', 'city', 'state', 'zipCode'].some(
    key => !parsed.data[key as 'address' | 'city' | 'state' | 'zipCode'].trim()
  )) {
    throw new CheckoutError(400, 'Source column mapping is incomplete or invalid.')
  }
  const mapping = parsed.data
  return records.map((input, index) => {
    const record = objectRecord(input)
    return {
      // Browser IDs can be duplicated or forged. Index IDs bind verdicts uniquely.
      id: String(index),
      address_line_1: field(record, mapping.address),
      address_line_2: field(record, mapping.address2),
      city: field(record, mapping.city),
      state: field(record, mapping.state),
      zip: field(record, mapping.zipCode),
      first_name: field(record, mapping.firstName),
      last_name: field(record, mapping.lastName),
      email: field(record, mapping.email),
      phone: field(record, mapping.phone),
      company: field(record, mapping.company || 'company'),
    }
  })
}

export function normalizeSavedListRecord(input: unknown): CheckoutSourceRecord {
  const record = objectRecord(input)
  const id = z.string().uuid().safeParse(record.id)
  if (!id.success) throw new CheckoutError(409, 'Mailing list contains an invalid record ID.')
  const extras = record.additional_data == null ? {} : objectRecord(record.additional_data)
  const get = (column: string, ...aliases: string[]): string => {
    const direct = field(record, column)
    if (direct) return direct
    for (const key of [column, ...aliases]) {
      const value = field(extras, key)
      if (value) return value
    }
    return ''
  }
  return {
    id: id.data.toLowerCase(),
    address_line_1: get('address_line1', 'address_line_1', 'address'),
    address_line_2: get('address_line2', 'address_line_2'),
    city: get('city'),
    state: get('state'),
    zip: get('zip_code', 'zip', 'zipcode'),
    first_name: get('first_name'),
    last_name: get('last_name'),
    email: get('email'),
    phone: get('phone'),
    company: get('company', 'company_name'),
  }
}
