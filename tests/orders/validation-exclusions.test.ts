import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { describe, it } from 'mocha'
import { createClient } from '@supabase/supabase-js'
import { handleValidationRequest } from '@/lib/orders/validation-request'
import { validationExclusionIssue } from '@/lib/orders/validation-exclusions'
import { uploadMetadata } from '@/lib/orders/saved-recipients'

const owner = randomUUID(), other = randomUUID(), listId = randomUUID()
const mapping = { address: 'street', address2: 'unit', city: 'city', state: 'state', zipCode: 'zip' }
const records = [0, 1].map(i => ({
  id: i ? randomUUID() : 'abcdef12-1234-4234-9234-1234567890ab', street: '42 Example Road', unit: 'Apt #0' + (i + 1), city: 'Example', state: 'MA', zip: '01234',
}))
type Row = Record<string, unknown>
type Source = 'manual' | 'saved' | 'upload'
type Fault = 'count' | 'overlap' | 'partial' | 'database' | 'wrong-owner'
const blocked = {
  id: randomUUID(), address_line1: '42 EXAMPLE RD UNIT 01', address_line2: '', zip_code: '01234-0005',
  status: 'doNotContact', mailing_lists: { created_by: owner, is_active: false },
}

function scenario(source: Source, suppressed: Row[], fault?: Fault) {
  const queries: URLSearchParams[] = []
  const writes: string[] = []
  const saved = records.map((r, i) => ({
    mailing_lists: { id: listId, created_by: owner, is_active: true },
    id: r.id, mailing_list_id: listId, status: 'active', address_line1: r.street, address_line2: r.unit,
    city: r.city, state: r.state, zip_code: r.zip, ...(source === 'upload' ? {
      data_source: 'order_upload', metadata: uploadMetadata(i, null), additional_data: { address: 'Unselected' },
    } : {}),
  }))
  if (source === 'upload') saved.reverse()
  const fetchRows: typeof fetch = async (input, init) => {
    const url = new URL(String(input)), q = url.searchParams
    const table = url.pathname.split('/').at(-1)
    const method = init?.method ?? 'GET'
    if (method !== 'GET') {
      writes.push(method + ' ' + table)
      return Response.json({ id: listId })
    }
    if (table === 'mailing_lists') {
      assert.equal(q.get('created_by'), 'eq.' + owner)
      assert.equal(q.get('id'), 'eq.' + listId)
      assert.equal(q.get('is_active'), 'eq.true')
      assert.equal(q.get('metadata->orderUploadStage'), 'is.null')
      return Response.json([{ id: listId }])
    }
    assert.equal(table, 'mailing_list_records')
    if (q.has('mailing_list_id')) {
      assert.equal(q.get('mailing_list_id'), 'eq.' + listId)
      assert.equal(q.get('status'), 'eq.active')
      assert.equal(q.get('mailing_lists.created_by'), 'eq.' + owner)
      assert.equal(q.get('mailing_lists.is_active'), 'eq.true')
      assert.equal(q.get('mailing_lists.metadata->orderUploadStage'), 'is.null')
      return Response.json(saved, { headers: { 'Content-Range': '0-1/2' } })
    }
    queries.push(q)
    const from = Number(q.get('offset'))
    if (fault === 'database' && from === 500) {
      return Response.json({ message: 'Fictional private failure' }, { status: 500 })
    }
    const exclusions = suppressed.filter(item => (item.mailing_lists as Row).created_by === owner)
    const page = exclusions.slice(from, from + Number(q.get('limit')))
    if (from && fault === 'partial') page.length = 0
    if (from && fault === 'overlap') page[0] = exclusions[0]
    if (from && fault === 'wrong-owner') page[0] = { ...page[0], mailing_lists: { created_by: other } }
    return Response.json(page, {
      headers: { 'Content-Range': '*/' + (exclusions.length + (from && fault === 'count' ? 1 : 0)) },
    })
  }
  const db = createClient('http://127.0.0.1:1', 'fictional', {
    global: { fetch: fetchRows }, auth: { autoRefreshToken: false, persistSession: false },
  })
  let provider = 0
  const listData = source === 'manual' ? { source: 'list_builder', records }
    : { source: 'saved_list', mailingListId: listId, expectedCount: 2 }
  const run = () => handleValidationRequest(new Request('http://localhost/api/accuzip/upload', {
    method: 'POST', body: JSON.stringify({ columnMapping: mapping, listData }),
  }), owner, () => db, async () => { provider++; throw Error('Unexpected provider call') }, {
    NODE_ENV: 'test', ACCUZIP_SKIP_VALIDATION: 'true', NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1',
    STRIPE_SECRET_KEY: 'sk_test_fixture', NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: 'pk_test_fixture',
  })
  function verify() {
    assert.equal(provider, 0)
    for (const query of queries) {
      assert.equal(query.get('mailing_lists.created_by'), 'eq.' + owner)
      assert.equal(query.has('mailing_lists.is_active'), false)
      assert.equal(query.get('or'), '(status.neq.active,status.is.null)')
      assert.equal(query.get('order'), 'id.asc')
      assert.equal(query.get('limit'), '500')
      assert.match(query.get('select')!, /mailing_lists!inner\(created_by\)/)
      assert.doesNotMatch(query.toString(), /01234|EXAMPLE|first_name|last_name|email|phone/i)
    }
  }
  return { queries, writes, run, verify, db }
}

const prior = Array.from({ length: 500 }, (_, i) => ({
  ...blocked, id: randomUUID(), address_line1: i + ' Other St',
}))
describe('Current mailing exclusions before validation', () => {
  for (const source of ['manual', 'saved', 'upload'] as const) {
    it('holds ' + source + ' selections on an archived exclusion at position 501 without a write', async () => {
      for (const status of ['doNotContact', 'returnedMail', null]) {
        const check = scenario(source, [...prior, { ...blocked, status }])
        const response = await check.run()
        assert.equal(response.status, 409)
        assert.equal(response.headers.get('cache-control'), 'private, no-store')
        const message = await response.text()
        assert.match(message, /excluded address/)
        assert.doesNotMatch(message, /jobId|42 EXAMPLE|01234|deliverableRecords|doNotContact|returnedMail/)
        assert.deepEqual(check.queries.map(q => q.get('offset')), ['0', '500'])
        assert.deepEqual(check.writes, [])
        check.verify()
      }
    })
    it('keeps an independent apartment and another owner separate for ' + source, async () => {
      const check = scenario(source, [
        { ...blocked, address_line1: '42 EXAMPLE RD UNIT 03' },
        { ...blocked, id: randomUUID(), mailing_lists: { created_by: other } },
      ])
      const response = await check.run()
      assert.equal(response.status, 200)
      assert.equal((await response.json()).deliverableRecords, 2)
      assert.equal(check.queries.length, 2)
      assert.deepEqual(check.writes, ['POST accuzip_validation_jobs', 'PATCH accuzip_validation_jobs'])
      check.verify()
    })
  }

  it('keeps ID matches, historical alternate addresses and missing evidence on hold', async () => {
    for (const item of [
      { ...blocked, id: records[0].id, address_line1: '77 Other St' },
      { ...blocked, id: records[0].id.toUpperCase(), address_line1: '77 Other St' },
      { ...blocked, zip_code: '' },
      { ...blocked, data_source: 'order_upload', metadata: { uploadRow: 3 },
        address_line1: '42 Example Road', additional_data: { address_line_2: 'Unit 01' } },
    ]) {
      const check = scenario('manual', [item])
      assert.equal((await check.run()).status, 409)
      assert.deepEqual(check.writes, [])
      check.verify()
    }
  })

  it('does not continue after an incomplete, drifting or foreign second page', async () => {
    for (const fault of ['count', 'overlap', 'partial', 'database', 'wrong-owner'] as const) {
      const check = scenario('manual', [...prior, blocked], fault)
      const response = await check.run()
      assert.equal(response.status, fault === 'wrong-owner' ? 409 : 503)
      assert.doesNotMatch(await response.text(), /Fictional|01234|42 EXAMPLE|deliverableRecords/)
      assert.deepEqual(check.writes, [])
      check.verify()
    }
  })

  it('requires current result IDs, order, counts and standardized evidence before reuse', async () => {
    const check = scenario('manual', [])
    const source = records.map(r => ({ ...r, address_line_1: r.street, address_line_2: r.unit,
      phone: '', first_name: '', last_name: '', email: '' }))
    const rows = source.map(r => ({ ...r, is_deliverable: true, was_standardized: true, standardized_address: r }))
    for (const value of [null, {}, rows.slice(1), [...rows].reverse(), [rows[0], rows[0]],
      [{ ...rows[0], standardized_address: undefined }, rows[1]]]) {
      assert.ok(await validationExclusionIssue(check.db, owner, source, { mode: 'live', rows: value, deliverable: 2 }))
    }
    assert.ok(await validationExclusionIssue(check.db, owner, source, { mode: 'live', rows, deliverable: 1 }))
    assert.equal(await validationExclusionIssue(check.db, owner, source, { mode: 'live', rows, deliverable: 2 }), null)
  })
})
