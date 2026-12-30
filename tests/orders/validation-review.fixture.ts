// Execute the actual route and authentication wrapper with a fictional local
// database transport. Any unplanned network access or write fails this test.
import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { register } from 'tsconfig-paths'
import { sampleOrder } from './sample-order-cases'
import { NextRequest } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { mapDirectRecords } from '@/lib/orders/accuzip-intake'
import { uploadMetadata } from '@/lib/orders/saved-recipients'
import { validationKey } from '@/lib/orders/validation-reuse'
import { assembleBatch } from '@/lib/orders/accuzip-processor'
import { validationSelection } from '@/lib/orders/validation-selection'
import { reviewValidation } from '@/lib/orders/validation-review'
import { viewerHeader } from '@/lib/orders/history-page'

const owner = randomUUID(), other = randomUUID(), jobId = randomUUID(), mailingListId = randomUUID()
const original = randomUUID()
const checkedAt = Date.now() - 60_000
const timestamp = new Date(checkedAt).toISOString()
const columnMapping = { firstName: 'given', lastName: 'family', address: 'street', address2: 'unit',
  city: 'city', state: 'state', zipCode: 'postal', email: 'email', phone: 'phone' }
const manual = Array.from({ length: 3 }, (_, i) => ({
  id: randomUUID(), given: 'Fictional', family: 'Neighbor', street: (10 + i) + ' Example Ave',
  unit: i ? 'Apt 02' : '', city: 'Example', state: 'MA', postal: '01234', email: 'owner@example.invalid', phone: 'private-phone',
}))
const order = sampleOrder(owner, jobId, timestamp, manual)
const savedRows = manual.map((row, i) => ({
  id: row.id, first_name: row.given, last_name: row.family, address_line1: row.street, address_line2: row.unit,
  city: row.city, state: row.state, zip_code: row.postal, email: row.email, phone: row.phone,
  data_source: 'order_upload', metadata: uploadMetadata(i, null), additional_data: { address: 'unused' },
})).reverse()
const manualSelection = { columnMapping, listData: { source: 'list_builder' as const, records: manual } }
const savedSelection = { columnMapping, listData: { source: 'saved_list' as const, mailingListId, expectedCount: 3 } }
const direct = mapDirectRecords(manual, columnMapping)

type Row = Record<string, unknown>
let job: Row | undefined, earlier: Row | undefined
let duringLookup: 'archive' | 'edit' | undefined
let differentParent = false
let active = true, suppressed = false, outage = false, pending = false, corrupt = false
const calls: string[] = [], unexpected: string[] = []
const transport: typeof fetch = async (input, options) => {
  const u = new URL(String(input)), q = u.searchParams
  const table = u.pathname.split('/').at(-1)
  calls.push(table ?? '?')
  if (u.origin !== 'http://127.0.0.1:1' || options?.method !== 'GET' ||
      /01234|Example|Fictional|private-phone/.test(u.toString()) || q.get('select') === '*') {
    unexpected.push('transfer')
    throw Error('Unexpected operation')
  }
  const rows = (data: unknown[]) => Response.json(data, { headers: { 'Content-Range': '*/' + data.length } })
  const checkout = order.lookup(table, q)
  if (checkout) return rows(checkout)
  if (table === 'accuzip_validation_jobs') {
    if (!q.has('user_id')) unexpected.push('unscoped')
    if (q.get('user_id') !== 'eq.' + owner) return rows([])
    if (outage) return Response.json({ message: 'private failure' }, { status: 500 })
    if (q.get('id') === 'eq.' + jobId) return rows(job ? [job] : [])
    return rows(earlier ? [earlier] : [])
  }
  if (table === 'mailing_lists') {
    if (q.get('created_by') !== 'eq.' + owner || q.get('id') !== 'eq.' + mailingListId ||
        q.get('is_active') !== 'eq.true' || q.get('metadata->orderUploadStage') !== 'is.null') unexpected.push('list')
    return rows(active ? [{ id: mailingListId, name: 'Synthetic', is_active: true, created_by: owner,
      updated_at: timestamp, source_type: 'upload', purchase_count: 0 }] : [])
  }
  if (table === 'mailing_list_records') {
    if (q.get('mailing_list_id') === 'eq.' + mailingListId && q.get('status') === 'eq.active') {
      if (q.get('mailing_lists.created_by') !== 'eq.' + owner ||
          q.get('mailing_lists.is_active') !== 'eq.true' ||
          q.get('mailing_lists.metadata->orderUploadStage') !== 'is.null') unexpected.push('unscoped-page')
      const current = corrupt ? [{ ...savedRows[0], address_line2: 'Apt 09' }, ...savedRows.slice(1)] : savedRows
      return rows(current.map(r => ({ ...r,
        mailing_lists: { id: mailingListId, created_by: differentParent ? other : owner, is_active: active },
      })))
    }
    if (q.get('mailing_lists.created_by') !== 'eq.' + owner) unexpected.push('exclusions')
    return rows(suppressed ? [{
      ...savedRows[2], id: randomUUID(), status: 'doNotContact', mailing_lists: { created_by: owner },
    }] : [])
  }
  if (table === 'validation_receipts') {
    if (q.get('owner_id') !== 'eq.' + owner || !q.has('fingerprint')) unexpected.push('receipt')
    if (duringLookup === 'archive') active = false
    if (duringLookup === 'edit') corrupt = true
    return rows(pending ? [{ job_id: jobId, stage: 'requested' }] : [])
  }
  unexpected.push('unknown')
  throw Error('Unexpected table')
}

const db = createClient('http://127.0.0.1:1', 'fictional', {
  global: { fetch: transport }, auth: { persistSession: false, autoRefreshToken: false },
})
function makeJob(records = direct, list: string | null = null, mode = 'live', rejectAll = false) {
  const { fingerprint } = validationKey(owner, list, records, checkedAt)
  const batch = assembleBatch(records, records.map((r, i) => ({
    recordId: r.id, valid: !rejectAll && (mode !== 'live' || i !== 1),
    standardized: mode !== 'live' ? undefined : {
      line1: r.address_line_1, line2: r.address_line_2, city: r.city, state: r.state, zip: r.zip, plus4: '1234',
    },
  })))
  // A warning on an accepted row does not turn it into a rejected address.
  if (mode === 'live' && records.length > 1) {
    batch.validatedRecords[0].validation_errors = ['private warning']
    batch.validatedRecords[1].validation_errors = null
  }
  return {
    id: jobId, user_id: owner, status: 'completed', completed_at: timestamp, created_at: timestamp,
    column_mapping: { ...columnMapping, validationMode: mode, mailingListId: list, fingerprint },
    records_data: records, validated_records: batch.validatedRecords, total_records: records.length,
    deliverable_count: batch.deliverableCount, undeliverable_count: batch.undeliverableCount,
  }
}
function stub(name: string, exports: unknown) {
  const id = require.resolve(name)
  require.cache[id] = { id, filename: id, loaded: true, exports } as NodeModule
}

async function run() {
  register({ baseUrl: process.cwd(), paths: {
    '@/*': ['./*'], 'server-only': ['node_modules/next/dist/compiled/server-only/empty.js'],
  } })
  global.fetch = async () => { unexpected.push('network'); throw Error('Unexpected call') }
  process.env.ACCUZIP_CACHE_ONLY = 'true'
  const auth = { getUser: (id?: string) => ({ data: { user: id === owner || id === other ? { id } : null } }) }
  stub('@/utils/supabase/service', { createClient: () => db, createServiceClient: () => ({ auth }) })
  stub('@/utils/supabase/server', { createClient: () => ({ auth }) })
  stub('@/lib/api/accuzip/validation', {
    batchValidateRecords() { unexpected.push('new-check'); throw Error('Unexpected validation request') },
  })
  const { GET, POST } = await import('@/app/api/accuzip/results/[jobId]/route')
  const upload = await import('@/app/api/accuzip/upload/route')
  const url = 'http://localhost/api/accuzip/results/'
  const summary = { selection: manualSelection, view: 'summary' }
  const issues = { ...summary, view: 'issues' }
  async function check(status: number, body?: unknown, user: string = owner, viewer = user, id: string = jobId) {
    const headers = { authorization: 'Bearer ' + user, [viewerHeader]: viewer }
    const request = new NextRequest(url + id, body === undefined ? { headers }
      : { method: 'POST', headers, body: JSON.stringify(body) })
    const response = await (body === undefined ? GET : POST)(request, { params: Promise.resolve({ jobId: id }) })
    const raw = await response.text()
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
    assert.doesNotMatch(raw, /Fictional|10 Example|12 Example|Neighbor|example.invalid|private|unused|user_id|fingerprint/)
    if (status === 200) assert.equal(response.headers.get(viewerHeader), 'matched')
    else assert.doesNotMatch(raw, /records"|01234|Example Ave|jobId|deliverableRecords/)
    assert.equal(response.status, status, 'Check ' + status + ', got ' + response.status)
    return JSON.parse(raw)
  }
  job = makeJob()
  await check(401, summary, 'signed-out')
  await check(409, summary, owner, other)
  await check(400, summary, owner, owner, 'missing')
  await check(400, summary, owner, owner, '00000000-0000-0000-0000-000000000000')
  await check(400, { ...summary, newValidation: true })
  await check(400, { ...summary, page: 1 })
  for (const page of [0, -1, 1.5, 5001, '2']) await check(400, { ...issues, page })
  for (const who of ['signed-out', owner]) {
    const response = await upload.POST(new NextRequest('http://localhost/api/accuzip/upload', {
      method: 'POST', headers: { authorization: 'Bearer ' + who, [viewerHeader]: other }, body: '{}',
    }), {})
    assert.equal(response.status, who === owner ? 409 : 401)
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
  }
  assert.deepEqual(calls, [])
  await check(404, issues, other)
  const receipt = await check(200, summary)
  assert.equal(receipt.jobId, jobId)
  assert.equal(receipt.deliverableRecords, 2)
  assert.equal(receipt.undeliverableRecords, 1)
  assert.deepEqual(Object.keys(receipt).sort(), [
    'deliverableRecords', 'jobId', 'reused', 'status', 'totalRecords', 'undeliverableRecords', 'validatedAt', 'validationMode',
  ])
  const panel = await check(200, issues)
  assert.deepEqual(panel.receipt, receipt)
  assert.deepEqual(await check(200), panel)
  assert.deepEqual(panel.records, [{
    id: manual[1].id, position: 2, is_deliverable: false, validation_errors: ['Review the address before mailing.'],
    address_line_1: '11 Example Ave', address_line_2: 'Apt 02', city: 'Example', state: 'MA', zip: '01234',
  }])
  const base = makeJob()
  const { createProjectionCheck } = await import('./validation-projections')
  const read = await createProjectionCheck(owner, other, jobId, calls, order.link)
  job = { ...base, error_message: 'private diagnostic' }
  assert.deepEqual(await read('status', 200), {
    jobId, status: 'completed', totalRecords: 3, processed: 3,
    deliverableCount: 2, undeliverableCount: 1, completedAt: timestamp, error: null,
  })
  const shown = await read('recipients', 200)
  assert.deepEqual(shown.records.map((r: Row) => r.addressLine1), ['10 Example Ave', '12 Example Ave'])
  assert.equal(shown.records[0].zipCode, '01234-1234')
  assert.deepEqual(shown.records.map((r: { recipient: { index: number } }) => r.recipient.index), [0, 1])
  assert.deepEqual(await read('recipients', 200, { search: '11' }), { records: [] })
  const onePiece = await read('recipients', 200, { search: '12 Example' })
  assert.deepEqual(onePiece.records, [shown.records[1]])
  await order.check(read)
  const currentSample = await order.checkReference(db, shown.records[1].recipient)
  for (const status of ['processing', 'pending', 'error']) {
    job = { ...base, status, deliverable_count: null, completed_at: null, error_message: 'private diagnostic' }
    const progress = await read('status', 200)
    assert.equal(progress.status, status)
    assert.equal(progress.reviewRequired, true)
    assert.deepEqual(Object.keys(progress).sort(), ['error', 'jobId', 'reviewRequired', 'status'])
    await read('recipients', 409)
  }
  const [first, middle, last] = base.validated_records
  for (const patch of [
    { status: 'processing' }, { status: 'error' }, { completed_at: new Date(Date.now() + 60000).toISOString() },
    { completed_at: new Date(Date.now() - 86400000).toISOString() }, { total_records: 4 },
    { deliverable_count: 3, undeliverable_count: 0 },
    { column_mapping: { ...base.column_mapping, validationMode: 'skipped_dev' } },
    { column_mapping: { ...base.column_mapping, fingerprint: 'different' } },
    { validated_records: [{ ...first, was_standardized: false }, middle, last] },
    { validated_records: [{ ...first, standardized_address: { ...first.standardized_address, city: '', state: '' } }, middle, last] },
    { validated_records: [last, middle, first] }, { validated_records: [first, first, last] },
    { validated_records: [first, middle] }, { validated_records: [first, { ...middle, city: 'Changed' }, last] },
    { records_data: [...direct].reverse() },
  ]) {
    job = { ...base, ...patch }
    await check(409, issues)
    await check(409)
    await read('recipients', 409)
    if (!patch.status) await read('status', 409)
  }
  job = { ...base, user_id: other }
  await check(404, issues)
  job = { ...base, id: randomUUID() }
  await check(404, issues)
  job = base
  outage = true
  await check(503, issues)
  await read('status', 503)
  await read('recipients', 503)
  outage = false
  pending = true
  await check(409, summary)
  await read('status', 409)
  await read('recipients', 409)
  pending = false
  suppressed = true
  assert.equal(await currentSample(), false)
  await check(409, issues)
  await read('status', 409)
  await read('recipients', 409)
  suppressed = false
  for (const selection of [
    { ...manualSelection, columnMapping: { ...columnMapping, firstName: 'name' } },
    { ...manualSelection, listData: { ...manualSelection.listData, records: [...manual].reverse() } },
    { ...manualSelection, listData: { ...manualSelection.listData, records: [{ ...manual[0], unit: '09' }, ...manual.slice(1)] } },
    savedSelection,
  ]) await check(409, { selection, view: 'summary' })
  job = makeJob(direct, null, 'live', true)
  assert.equal((await check(200, summary)).deliverableRecords, 0)

  // Stored JSON field order differs from intake. Reconstruct the same saved
  // upload, then change one apartment without changing its record count.
  const current = await validationSelection(db, owner, savedSelection)
  assert.ok('records' in current)
  order.useList(mailingListId)
  const stored = makeJob(current.records, mailingListId)
  job = { ...stored, records_data: stored.records_data.map(r => Object.fromEntries(Object.entries(r).reverse())) }
  const reviewed = { view: 'issues', selection: savedSelection }
  assert.deepEqual((await check(200, reviewed)).records, panel.records)
  assert.deepEqual((await check(200)).records, panel.records)
  assert.equal((await read('status', 200)).processed, 3)
  const secondList = await read('recipients', 200)
  assert.equal(secondList.records.length, 2)
  const savedFile = await order.checkReference(db, secondList.records[1].recipient)
  for (const origin of ['purchased', 'licensed', 'unknown']) {
    savedRows[0].data_source = origin
    await read('recipients', 409)
    assert.equal(await savedFile(), false)
  }
  savedRows[0].data_source = 'order_upload'
  assert.equal(await savedFile(), true)
  await order.renderLinked(db, read, changed => { corrupt = changed })
  corrupt = true
  await check(409, reviewed)
  await read('status', 409)
  await read('recipients', 409)
  corrupt = false
  active = false
  await check(409, reviewed)
  await read('status', 409)
  await read('recipients', 409)
  active = true
  await check(409, issues)
  assert.equal((await check(200, reviewed)).receipt.jobId, jobId)

  for (const change of ['archive', 'edit'] as const) {
    duringLookup = change
    await check(409, reviewed)
    active = true
    corrupt = false
    await read('status', 409)
    active = true
    corrupt = false
    await read('recipients', 409)
    duringLookup = undefined
    active = true
    corrupt = false
  }
  differentParent = true
  await check(409, reviewed)
  differentParent = false

  const many = Array.from({ length: 41 }, (_, i) => ({
    ...manual[0], id: randomUUID(), street: (300 + i) + ' Paper Court',
  }))
  const pageRequest = (page: number) => ({
    view: 'issues', page, selection: { columnMapping, listData: { source: 'list_builder', records: many } },
  })
  job = makeJob(mapDirectRecords(many, columnMapping), null, 'live', true)
  for (const page of [1, 2, 3, 2]) {
    const data = await check(200, pageRequest(page))
    assert.equal(data.page, page)
    assert.equal(data.receipt.undeliverableRecords, 41)
    assert.deepEqual(data.records.map((r: Row) => [r.id, r.position]),
      many.slice((page - 1) * 20, page * 20).map((r, i) => [r.id, (page - 1) * 20 + i + 1]))
  }
  await check(409, pageRequest(4))
  many[40].unit = 'Suite 04'
  await check(409, pageRequest(1))

  const only = makeJob([direct[0]])
  job = { ...only, column_mapping: { ...only.column_mapping, reusedFrom: original } }
  const one = { ...summary, selection: { columnMapping, listData: { source: 'list_builder', records: [manual[0]] } } }
  await check(409, one)
  earlier = { ...only, id: original }
  assert.equal((await check(200, one)).reused, true)
  earlier = { ...only, id: original, completed_at: new Date(checkedAt + 1).toISOString() }
  await check(409, one)

  const local = {
    NODE_ENV: 'test', ACCUZIP_SKIP_VALIDATION: 'true', NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1',
    STRIPE_SECRET_KEY: 'sk_test_fixture', NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: 'pk_test_fixture',
  }
  job = makeJob(direct, null, 'skipped_dev')
  const localRead = (clock = Date.now) => reviewValidation(new Request(url + jobId, {
    method: 'POST', body: JSON.stringify(summary),
  }), owner, jobId, () => db, local, clock)
  const test = await localRead()
  assert.equal(test.status, 200)
  assert.equal((await test.json()).validationMode, 'skipped_dev')
  let elapsed = 86_399_999
  assert.equal((await localRead(() => checkedAt + elapsed++)).status, 409)
  assert.equal((await localRead(() => checkedAt + 86_399_999)).status, 200)
  assert.equal((await localRead(() => checkedAt - 1)).status, 409)
  assert.deepEqual(unexpected, [])
  console.log('Verified read-only job review, owner, source, expiry, exclusion and issue privacy')
}
run().catch(e => { console.error(e); process.exitCode = 1 })
