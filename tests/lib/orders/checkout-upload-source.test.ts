import { describe, it } from 'mocha'
import { strict as assert } from 'node:assert'
import { z } from 'zod'
import * as errors from '../../../lib/orders/checkout-errors'
import * as source from '../../../lib/orders/checkout-source'
import * as recordsModule from '../../../lib/orders/checkout-records'
import * as processor from '../../../lib/orders/accuzip-processor'
import {
  CheckoutSourceRecordSchema, normalizeInlineRecords, sourceDigest, type CheckoutSourceRecord,
} from '../../../lib/orders/checkout-records'
import {
  FakeCheckoutDb, inlineRow, JOB_ID, LIST_ID, MAPPING, OTHER_ID, OWNER_ID, savedRow,
} from './checkout-source-fakes'
import { loadIsolatedRoute } from '../../helpers/isolated-route'
import { fakeAuth, fakeNextServer, jsonRequest, type TestResponse, type TestRouteHandler } from '../../helpers/checkout-fakes'

interface UploadOptions {
  key?: string | null
  production?: boolean
  skip?: boolean
  verdicts?: { recordId: string; valid: boolean }[]
}

async function upload(db: FakeCheckoutDb, body: unknown, options: UploadOptions = {}) {
  const env: Record<string, string | undefined> = {
    NODE_ENV: options.production === false ? 'development' : 'production',
    ACCUZIP_API_KEY: options.key === undefined ? 'test-only-key' : options.key ?? undefined,
    ACCUZIP_SKIP_VALIDATION: options.skip ? 'true' : undefined,
  }
  const sent: CheckoutSourceRecord[] = []
  const logs: string[] = []
  const captureLog = (...values: unknown[]) => { logs.push(values.map(String).join(' ')) }
  const route = loadIsolatedRoute<{ POST: TestRouteHandler }>('app/api/accuzip/upload/route.ts', {
    zod: { z },
    'next/server': fakeNextServer,
    '@/lib/auth/middleware': fakeAuth(OWNER_ID),
    '@/utils/supabase/service': { createClient: () => db.client() },
    '@/lib/orders/checkout-errors': errors,
    '@/lib/orders/checkout-records': recordsModule,
    '@/lib/orders/checkout-source': source,
    '@/lib/orders/accuzip-processor': processor,
    '@/lib/api/accuzip/validation': {
      batchValidateRecords: async (records: CheckoutSourceRecord[]) => {
        sent.push(...records)
        return options.verdicts ?? records.map(record => ({ recordId: record.id, valid: true }))
      },
    },
  }, {
    env,
    console: { debug: captureLog, error: captureLog, info: captureLog, log: captureLog, warn: captureLog },
  })
  return { response: await route.POST(jsonRequest(body)), sent, logs }
}

async function responseBody(response: TestResponse): Promise<Record<string, unknown>> {
  return await response.json() as Record<string, unknown>
}

const savedBody = () => ({
  columnMapping: MAPPING,
  listData: { source: 'saved_list', mailingListId: LIST_ID },
})

describe('AccuZip upload checkout source binding', () => {
  it('binds every saved row to a version-1 job while preserving the response', async () => {
    const db = new FakeCheckoutDb(Array.from({ length: 1003 }, (_, i) => savedRow(i + 1)))
    const body = savedBody()
    const { response, sent } = await upload(db, {
      ...body, listData: { ...body.listData, records: [inlineRow()], totalRecords: 1 },
    })
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), {
      jobId: JOB_ID, totalRecords: 1003, status: 'pending', validationMode: 'live',
    })
    await db.finished
    assert.equal(sent.length, 1003)
    assert.equal(db.inserted?.checkout_version, 1)
    assert.equal(db.inserted?.source_kind, 'saved_list')
    assert.equal(db.inserted?.source_list_id, LIST_ID)
    assert.equal(db.inserted?.validation_mode, 'live')
    const records = CheckoutSourceRecordSchema.array().parse(db.inserted?.records_data)
    assert.equal(db.inserted?.source_digest, sourceDigest(records))
    assert.equal(db.inserted?.total_records, records.length)
    assert.equal(db.updates.at(-1)?.status, 'completed')
  })

  it('uses identical inline normalization and unique IDs for the stored job and validator', async () => {
    const db = new FakeCheckoutDb()
    const rows = [inlineRow(), inlineRow()].map(row => ({ ...row, id: 'duplicate' }))
    const { response, sent } = await upload(db, {
      columnMapping: MAPPING, listData: { source: 'list_builder', records: rows },
    })
    assert.equal(response.status, 200)
    await db.finished
    const expected = normalizeInlineRecords(rows, MAPPING)
    assert.deepEqual(structuredClone(db.inserted?.records_data), expected)
    assert.deepEqual(structuredClone(sent), expected)
    assert.equal(db.inserted?.source_digest, sourceDigest(expected))
    assert.equal(db.inserted?.source_kind, 'inline')
    assert.equal(db.inserted?.source_list_id, null)
    const completed = db.updates.at(-1)
    const results = CheckoutSourceRecordSchema.array().parse(completed?.validated_records)
    assert.equal(sourceDigest(results), sourceDigest(expected))
  })

  it('never marks development or production skip mode as live', async () => {
    for (const options of [{ key: null, production: false }, { key: null, skip: true }]) {
      const db = new FakeCheckoutDb()
      const { response } = await upload(db, savedBody(), options)
      assert.equal(response.status, 200)
      assert.equal((await responseBody(response)).validationMode, 'skipped_dev')
      assert.equal(db.inserted?.validation_mode, 'skipped_dev')
      await db.finished
    }
  })

  it('does not create a job when production validation has no key or skip permission', async () => {
    const db = new FakeCheckoutDb()
    const { response, sent } = await upload(db, savedBody(), { key: null })
    assert.equal(response.status, 503)
    assert.equal(db.inserted, null)
    assert.equal(sent.length, 0)
  })

  it('rejects explicit uploads that were not saved as complete lists', async () => {
    const db = new FakeCheckoutDb()
    const { response, sent } = await upload(db, {
      columnMapping: MAPPING, listData: { source: 'upload', uploadedFileId: 'preview', records: [inlineRow()] },
    })
    assert.equal(response.status, 400)
    assert.match(String((await responseBody(response)).error), /Save the complete uploaded list/)
    assert.equal(db.inserted, null)
    assert.equal(sent.length, 0)
    assert.equal(db.calls.length, 0)
  })

  it('does not create validation jobs for another user list or selected subsets', async () => {
    const db = new FakeCheckoutDb()
    db.list = { id: LIST_ID, created_by: OTHER_ID, team_id: null }
    const denied = await upload(db, savedBody())
    assert.equal(denied.response.status, 403)
    assert.equal(db.inserted, null)
    const body = savedBody()
    const subset = await upload(db, { ...body, listData: { ...body.listData, selectedRecords: ['id'] } })
    assert.equal(subset.response.status, 400)
    assert.equal(db.inserted, null)
    assert.equal(subset.sent.length, 0)
  })

  it('returns safe errors without source fields or database details', async () => {
    const db = new FakeCheckoutDb()
    db.fail = { table: 'mailing_list_records', mode: 'read' }
    const failed = await upload(db, savedBody())
    assert.equal(failed.response.status, 500)
    assert.doesNotMatch(JSON.stringify(await failed.response.json()), /PRIVATE_DATABASE_DETAIL/)
    const invalid = await upload(new FakeCheckoutDb(), {
      columnMapping: MAPPING,
      listData: { source: 'list_builder', records: [{ ...inlineRow(), city: { private: 'PRIVATE_SOURCE' } }] },
    })
    assert.equal(invalid.response.status, 400)
    assert.doesNotMatch(JSON.stringify(await invalid.response.json()), /PRIVATE_SOURCE/)
  })

  it('fails the source-bound job when the validator returns duplicate record IDs', async () => {
    const db = new FakeCheckoutDb()
    const { response } = await upload(db, {
      columnMapping: MAPPING, listData: { source: 'list_builder', records: [inlineRow()] },
    }, { verdicts: [{ recordId: '0', valid: true }, { recordId: '0', valid: true }] })
    assert.equal(response.status, 200)
    await db.finished
    assert.equal(db.updates.at(-1)?.status, 'error')
    assert.ok(db.updates.every(update => update.status !== 'completed'))
  })

  it('reports an unsaved error status without exposing returned database details', async () => {
    const db = new FakeCheckoutDb()
    db.fail = { table: 'accuzip_validation_jobs', mode: 'update', status: 'error' }
    const { response, logs } = await upload(db, {
      columnMapping: MAPPING, listData: { source: 'list_builder', records: [inlineRow()] },
    }, { verdicts: [{ recordId: '0', valid: true }, { recordId: '0', valid: true }] })
    assert.equal(response.status, 200)
    // All fake operations resolve as microtasks; one turn drains the detached handler.
    await new Promise<void>(resolve => setImmediate(resolve))
    assert.deepEqual(db.calls.filter(call => call.mode === 'update').map(call => call.value?.status), [
      'processing', 'error',
    ])
    assert.deepEqual(db.updates.map(update => update.status), ['processing'])
    assert.deepEqual(logs, [
      'AccuZip validation processing failed.',
      'AccuZip validation status could not be saved.',
    ])
    assert.doesNotMatch(logs.join('\n'), /PRIVATE_DATABASE_DETAIL/)
  })
})
