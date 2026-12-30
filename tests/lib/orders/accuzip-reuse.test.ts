import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import { latestAddress, previousAddress, previousSubmission, validationKey } from '../../../lib/orders/validation-reuse'
import { assembleBatch } from '../../../lib/orders/accuzip-processor'

const now = Date.parse('2026-12-13T12:00:00Z')
const stamp = new Date(now - 1000).toISOString()
const record = {
  id: 'new', address_line_1: '12 Test Road', address_line_2: 'Unit 9',
  city: 'Boston', state: 'MA', zip: '02108', first_name: 'New', last_name: 'Reader', email: '', phone: '',
}
const stored = {
  ...record, id: 'old', first_name: 'Old', email: 'private@example.com',
  is_deliverable: true, was_standardized: true, validation_errors: null,
  standardized_address: {
    address_line_1: '12 TEST RD UNIT 9', address_line_2: '', city: 'BOSTON', state: 'MA',
    zip: '02108', zip_plus_4: '0005',
  },
}
const key = validationKey('user', null, [record], now)
const job = {
  id: key.id, user_id: 'user', column_mapping: { validationMode: 'live', fingerprint: key.fingerprint },
  total_records: 1, deliverable_count: 1, undeliverable_count: 0, status: 'completed',
  created_at: stamp, completed_at: stamp, validated_records: [stored],
}

describe('AccuZIP recent checks', () => {
  it('scopes job reservations to the account, list, record details, order and retry window', () => {
    assert.deepEqual(validationKey('user', null, [record], now + 2000), key)
    assert.notEqual(validationKey('user', null, [record], now + 300000).id, key.id)
    assert.notEqual(validationKey('other', null, [record], now).fingerprint, key.fingerprint)
    assert.notEqual(validationKey('user', 'list', [record], now).fingerprint, key.fingerprint)
    assert.notEqual(validationKey('user', null, [record, stored], now).id,
      validationKey('user', null, [stored, record], now).id)
    assert.notEqual(validationKey('user', null, [{ ...record, first_name: 'Other' }], now).id, key.id)
  })
  it('reuses exact completed jobs, blocks in-flight or ambiguous retries and expires old results', () => {
    const lookup = (changes: Partial<typeof job>, at = now) =>
      previousSubmission({ ...job, ...changes }, 'user', key.fingerprint, 1, at)
    const hit = lookup({})
    assert.ok(hit && hit !== 'pending' && hit.reused && hit.jobId === key.id && hit.deliverableRecords === 1)
    assert.equal(lookup({ user_id: 'other' }), null)
    assert.equal(lookup({ total_records: 2 }), null)
    assert.equal(lookup({ column_mapping: { ...job.column_mapping, validationMode: 'skipped_dev' } }), null)
    assert.equal(lookup({ column_mapping: { ...job.column_mapping, fingerprint: 'other' } }), null)
    assert.equal(lookup({ status: 'processing' }), 'pending')
    assert.equal(lookup({ status: 'error' }), 'pending')
    assert.equal(lookup({ deliverable_count: 2 }), 'pending')
    assert.equal(lookup({}, now + 86400000), null)
  })
  it('reuses only the standardized address from a verified batch, retaining the original verification time', () => {
    const source = { ...job, total_records: 2, undeliverable_count: 1,
      validated_records: [{ ...stored, is_deliverable: false, address_line_1: 'other' }, stored] }
    const hit = previousAddress(source, 'user', record, now)
    assert.ok(hit)
    assert.equal(hit.validatedAt, stamp)
    const row = assembleBatch([record], [hit.verdict]).validatedRecords[0]
    assert.equal(row.email, '')
    assert.equal(row.first_name, 'New')
    assert.equal(row.id, 'new')
    assert.deepEqual(row.standardized_address, stored.standardized_address)
  })
  it('compares completion instants and allows a result strictly newer than a disputed pair', () => {
    const rejected = { ...job, id: 'rejected', completed_at: stamp.replace('Z', '+00:00'),
      deliverable_count: 0, undeliverable_count: 1, validated_records: [{ ...stored, is_deliverable: false }] }
    assert.equal(latestAddress([job, rejected], 'user', record, now), null)
    const newer = { ...job, id: 'newer', completed_at: new Date(now - 999).toISOString() }
    assert.equal(latestAddress([job, newer, rejected], 'user', record, now)?.source, newer.id)
  })
  it('never inherits changed, expired, disputed, skipped or unowned delivery results', () => {
    const rejected = { ...job, deliverable_count: 0, undeliverable_count: 1,
      validated_records: [{ ...stored, is_deliverable: false }] }
    assert.equal(latestAddress([rejected, job], 'user', record, now), null)
    assert.equal(latestAddress([job, { ...rejected, completed_at: new Date(now - 500).toISOString() }], 'user', record, now), null)
    assert.equal(latestAddress([job, rejected], 'user', record, now), null)
    assert.equal(previousAddress({ ...job, total_records: 2, undeliverable_count: 1,
      validated_records: [stored, { ...stored, address_line_1: 'Other' }] }, 'user', record, now), null)
    assert.ok(latestAddress([{ ...rejected, user_id: 'other' }, job], 'user', record, now))
    for (const field of ['address_line_1', 'address_line_2', 'city', 'state', 'zip']) {
      assert.equal(previousAddress(job, 'user', { ...record, [field]: 'changed' }, now), null)
    }
    assert.equal(previousAddress(job, 'other', record, now), null)
    assert.equal(previousAddress(job, 'user', record, now + 86400000), null)
    for (const patch of [{ status: 'error' }, { completed_at: null }, { column_mapping: { validationMode: 'skipped_dev' } },
      { column_mapping: { validationMode: 'live', reusedFrom: 'prior' } }, { validated_records: [] },
      { validated_records: [{ ...stored, is_deliverable: false }] },
      { validated_records: [{ ...stored, was_standardized: false }] },
      { validated_records: [{ ...stored, standardized_address: { ...stored.standardized_address, zip_plus_4: null } }] },
      { total_records: 2, deliverable_count: 2, validated_records: [stored, { ...stored,
        standardized_address: { ...stored.standardized_address, zip_plus_4: '9999' } }] }]) {
      assert.equal(previousAddress({ ...job, ...patch }, 'user', record, now), null)
    }
  })
})
