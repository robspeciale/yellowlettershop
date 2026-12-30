import { strict as assert } from 'assert'
import { describe, it } from 'mocha'
import { validationMode } from '../../lib/orders/accuzip-mode'
import { mapDirectRecords, readAllPages, uploadSchema, validationSource } from '../../lib/orders/accuzip-intake'
import { assembleBatch } from '../../lib/orders/accuzip-processor'

describe('Order intake', () => {
  const local = {
    NODE_ENV: 'development',
    ACCUZIP_SKIP_VALIDATION: 'true',
    NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:42440',
    STRIPE_SECRET_KEY: 'sk_test_fixture',
    NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: 'pk_test_fixture',
  }
  const columnMapping = {
    address: 'address_line_1', city: 'city', state: 'state', zipCode: 'zip_code',
    firstName: 'first_name', lastName: 'last_name',
  }

  it('permits skips only with explicit local development and Stripe test configuration', () => {
    assert.equal(validationMode(local), 'skipped_dev')
    assert.equal(validationMode({ ...local, ACCUZIP_API_KEY: 'key' }), 'live')
    for (const override of [
      { NODE_ENV: 'production' }, { ACCUZIP_SKIP_VALIDATION: '' },
      { NEXT_PUBLIC_SUPABASE_URL: 'https://127.0.0.1.example.test' },
      { NEXT_PUBLIC_SUPABASE_URL: '' }, { STRIPE_SECRET_KEY: '' },
      { NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: '' },
    ]) assert.equal(validationMode({ ...local, ...override }), null)
  })

  it('blocks preview fallback until the complete uploaded list exists', () => {
    assert.equal(validationSource({ useMailingData: true, uploadedFile: {} as File }), null)
    const id = '29d31532-3794-40cf-8e9b-58616497ebf3'
    const listData = validationSource({ useMailingData: true, selectedListId: id, totalRecords: 12 })
    assert.deepEqual(listData, { source: 'saved_list', mailingListId: id, expectedCount: 12 })
    assert.ok(uploadSchema.safeParse({ columnMapping, listData }).success)
    assert.ok(!uploadSchema.safeParse({ columnMapping, listData: { source: 'saved_list', records: [{}] } }).success)
  })

  it('reads 12 records despite a 10-row cap and rejects a truncated second page', async () => {
    const rows = Array.from({ length: 12 }, (_, i) => ({ id: String(i) }))
    const page = async (start: number) => ({ data: rows.slice(start, start + 10), count: 12, error: null })
    assert.deepEqual(await readAllPages(page), rows)
    await assert.rejects(readAllPages(async from => from ? { ...await page(from), data: [] } : page(from)))
    await assert.rejects(readAllPages(async from => from ? { ...await page(from), count: 13 } : page(from)))
    await assert.rejects(readAllPages(async from => from ? { ...await page(from), error: {} } : page(from)))
  })

  it('preserves manual details and requires one verdict per record', () => {
    const rows = mapDirectRecords([
      { first_name: 'Test', address_line_1: '1 Test St', zip_code: '01234' },
      { first_name: 'Other', address_line_1: '2 Test St', zip_code: '01234' },
    ], columnMapping)
    assert.equal(rows[0].first_name, 'Test')
    assert.equal(rows[0].zip, '01234')
    const ok = { recordId: '0', valid: true }
    const rejected = { recordId: '1', valid: false }
    assert.throws(() => assembleBatch(rows, [ok]))
    assert.throws(() => assembleBatch(rows, [ok, ok]))
    assert.throws(() => assembleBatch(rows, [ok, { recordId: 'unknown', valid: true }]))
    const result = assembleBatch(rows, [rejected, ok])
    assert.equal(result.deliverableCount, 1)
    assert.equal(result.undeliverableCount, 1)
    assert.equal(result.validatedRecords[0].was_standardized, false)
    assert.ok(result.validatedRecords[1].validation_errors?.length)
  })
})
