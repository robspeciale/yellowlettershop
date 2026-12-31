import { describe, it } from 'mocha'
import { strict as assert } from 'node:assert'
import { CheckoutError } from '../../../lib/orders/checkout-errors'
import {
  CheckoutSourceRecordSchema, MAX_CHECKOUT_RECORDS, normalizeInlineRecords,
  normalizeSavedListRecord, sourceDigest, type CheckoutSourceRecord,
} from '../../../lib/orders/checkout-records'
import { inlineRow, MAPPING, savedRow } from './checkout-source-fakes'

describe('checkout source record normalization', () => {
  it('assigns unique stable index IDs instead of trusting browser IDs', () => {
    const rows = [inlineRow(), inlineRow()].map(row => ({ ...row, id: 'duplicate' }))
    const records = normalizeInlineRecords(rows, MAPPING)
    assert.deepEqual(records.map(record => record.id), ['0', '1'])
    assert.equal(records[0].company, 'Example Company')
    assert.deepEqual(normalizeInlineRecords(rows, MAPPING), records)
  })

  it('normalizes whitespace, nullable fields, and finite numeric ZIP values', () => {
    const row = { ...inlineRow(), first_name: ' Example ', zip_code: 78701, email: null }
    const [record] = normalizeInlineRecords([row], MAPPING)
    assert.equal(record.first_name, 'Example')
    assert.equal(record.zip, '78701')
    assert.equal(record.email, '')
    assert.equal(record.address_line_2, '')
  })

  it('rejects empty, oversized, and malformed source arrays', () => {
    for (const rows of [[], Array(MAX_CHECKOUT_RECORDS + 1).fill({}), [null], [[]], ['record']]) {
      assert.throws(() => normalizeInlineRecords(rows as Record<string, unknown>[], MAPPING), CheckoutError)
    }
  })

  it('rejects invalid mapped fields without returning their values', () => {
    for (const value of [{ private: 'PRIVATE_VALUE' }, [], true, Number.NaN, Infinity, '\0', 'x'.repeat(1025)]) {
      assert.throws(() => normalizeInlineRecords([{ ...inlineRow(), city: value }], MAPPING), error => {
        assert.ok(error instanceof CheckoutError)
        assert.doesNotMatch(error.message, /PRIVATE_VALUE/)
        return true
      })
    }
  })

  it('requires a real complete flat mapping, not a browser completion flag', () => {
    for (const mapping of [null, {}, { ...MAPPING, city: ' ' }, { ...MAPPING, city: {} }, { isComplete: true }]) {
      assert.throws(() => normalizeInlineRecords([inlineRow()], mapping), /mapping is incomplete or invalid/)
    }
  })

  it('keeps undeliverable source fields for the validator without trusting its result', () => {
    const [record] = normalizeInlineRecords([{ ...inlineRow(), city: '', state: null }], MAPPING)
    assert.equal(record.city, '')
    assert.equal(record.state, '')
  })

  it('maps canonical saved rows and additional-data company fields', () => {
    const row = savedRow(1)
    row.address_line1 = null
    row.additional_data = { address_line_1: '1 Alternate St', company_name: 'Example Company' }
    const record = normalizeSavedListRecord(row)
    assert.equal(record.address_line_1, '1 Alternate St')
    assert.equal(record.company, 'Example Company')
    assert.equal(record.id, row.id)
  })

  it('rejects invalid saved IDs and additional-data containers', () => {
    for (const row of [
      { ...savedRow(1), id: 'not-a-uuid' },
      { ...savedRow(1), additional_data: ['private'] },
      { ...savedRow(1), city: { private: 'value' } },
    ]) {
      assert.throws(() => normalizeSavedListRecord(row), CheckoutError)
    }
  })
})

describe('checkout source digest', () => {
  it('hashes a fixed property order and ignores non-source metadata', () => {
    const [record] = normalizeInlineRecords([inlineRow()], MAPPING)
    const reversed = Object.fromEntries(Object.entries(record).reverse()) as unknown as CheckoutSourceRecord
    const extra = { ...record, is_deliverable: true, pricing: 0, unchecked: 'ignored' }
    assert.match(sourceDigest([record]), /^[a-f0-9]{64}$/)
    assert.equal(sourceDigest([record]), sourceDigest([reversed]))
    assert.equal(sourceDigest([record]), sourceDigest([extra]))
  })

  it('detects changes to every canonical field and record order or count', () => {
    const records = normalizeInlineRecords([inlineRow(), inlineRow()], MAPPING)
    const digest = sourceDigest(records)
    for (const field of Object.keys(records[0]) as (keyof CheckoutSourceRecord)[]) {
      assert.notEqual(sourceDigest([{ ...records[0], [field]: 'changed' }, records[1]]), digest, field)
    }
    assert.notEqual(sourceDigest([...records].reverse()), digest)
    assert.notEqual(sourceDigest(records.slice(0, 1)), digest)
  })

  it('treats omitted stored company as canonical empty company', () => {
    const [record] = normalizeInlineRecords([inlineRow()], { ...MAPPING, company: 'missing' })
    const withoutCompany: Omit<CheckoutSourceRecord, 'company'> & { company?: string } = { ...record }
    delete withoutCompany.company
    const parsed = CheckoutSourceRecordSchema.parse(withoutCompany)
    assert.equal(parsed.company, '')
    assert.equal(sourceDigest([record]), sourceDigest([parsed]))
    assert.equal(sourceDigest([record]), sourceDigest([withoutCompany as CheckoutSourceRecord]))
  })
})
