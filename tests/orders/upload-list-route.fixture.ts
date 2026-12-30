// Keep the service and cookie bindings inside this process. No real database or validation calls.
import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { NextRequest } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { handleValidationRequest } from '@/lib/orders/validation-request'

type Row = Record<string, unknown>
type RevisionFault = 'wrong-zip' | 'wrong-unit' | 'duplicate' | 'unmapped' | 'invalid' | 'errors' |
  'legacy-db' | 'page' | 'during-read' | 'during-save' | 'wrong-team' | 'membership' | 'reassigned' | 'renamed' | 'new-stage' | 'empty' | 'empty-change' | 'wrong-reply' | 'lost-reply'
type Fault = RevisionFault | 'insert' | 'partial' | 'count' | 'counter' | 'ineligible' | 'publish' | 'interrupted' | 'inactive'
const owner = randomUUID()
const other = randomUUID()
const team = randomUUID()
const listId = randomUUID()
const mapping = {
  first_name: 'Given', last_name: 'Family', address_line_1: 'Street', address_line_2: 'Unit',
  city: 'Town', state: 'Region', zip_code: 'Postal', company: 'Org', email: null,
}
const rows = Array.from({ length: 501 }, (_, i) => ({
  Given: i === 0 ? '' : 'Example', Family: 'Sample', Street: (i + 1) + ' Example St',
  Unit: i === 0 ? 'Apt 02' : '', Town: 'Example', Region: 'MA', Postal: i ? '01234-5678' : '01234',
  Org: 'Example Co', Extra: 'Unmapped',
}))
const upload = { name: 'Example list', mappedFields: mapping, rows }
const calls: string[] = []
let fault: Fault | undefined
let list: Row | undefined
let records: Row[] = []
let job: Row | undefined
let member = team

// Use the installed query builder. Simulate PostgREST responses at the transport boundary.
const fetchRows: typeof fetch = async (input, init) => {
  const url = new URL(String(input))
  const query = url.searchParams
  const table = url.pathname.split('/').pop()
  const method = init?.method ?? 'GET'
  const exact = new Headers(init?.headers).get('prefer')?.includes('count=exact')
  const inputBody = init?.body ? JSON.parse(String(init.body)) : null
  const matches = (row: Row) => [...query.entries()].every(([key, value]) => {
    if (key.startsWith('mailing_lists.')) {
      const parent = row.mailing_lists as Row | undefined
      if (!parent || parent.id !== row.mailing_list_id) return false
      if (key === 'mailing_lists.metadata->orderUploadStage') {
        return value === 'is.null' && !Object.hasOwn(parent.metadata ?? {}, 'orderUploadStage')
      }
      return value === 'eq.' + parent[key.slice('mailing_lists.'.length)]
    }
    if (key === 'metadata->>orderUploadStage') return value === 'eq.' + (row.metadata as Row)?.orderUploadStage
    if (key === 'metadata->orderUploadStage') return value === 'is.null' && !Object.hasOwn(row.metadata ?? {}, 'orderUploadStage')
    if (key === 'metadata') return value === 'eq.' + JSON.stringify(row.metadata)
    if (value === 'is.null') return row[key] == null
    if (value.startsWith('lte.')) return String(row[key]) <= value.slice(4)
    if (value.startsWith('eq.')) return String(row[key]) === value.slice(3)
    if (value.startsWith('neq.')) return String(row[key]) !== value.slice(4)
    return true
  })
  const failure = () => Response.json({ message: 'private database failure' }, { status: 500 })
  const page = (data: Row[]) => {
    const filtered = data.filter(matches)
    const offset = Number(query.get('offset'))
    const limit = Number(query.get('limit') ?? '500')
    const range = { 'Content-Range': '*/' + (exact ? filtered.length : '*') }
    if (method === 'HEAD') {
      return new Response(null, { headers: fault === 'count' ? {} : range })
    }
    const fields = query.get('select')?.replace('mailing_lists!inner(id,created_by,is_active)', 'mailing_lists').split(',') ?? []
    const result = filtered.slice(offset, offset + limit)
      .map(row => fields.includes('*') ? row : Object.fromEntries(fields.map(key => [key, row[key]])))
    return Response.json(result, { headers: range })
  }
  calls.push(method + ' ' + table)
  if (table === 'team_members') {
    return page([{ team_id: member, user_id: owner, status: 'active' }])
  }
  if (table === 'mailing_lists') {
    if (method === 'GET') return page(list ? [list] : [])
    if (method === 'POST') {
      if (list && list.id === inputBody.id) {
        return Response.json({ code: '23505', message: 'private duplicate' }, { status: 409 })
      }
      const id = inputBody.id ?? listId
      list = { ...inputBody, id }
      return Response.json({ id, updated_at: inputBody.updated_at })
    }
    if (method === 'PATCH' && list && fault === 'during-save') {
      records[0].zip_code = '00000'
      ;(list.metadata as Row).orderUploadStage = randomUUID()
    }
    if (!list || !matches(list)) return method === 'PATCH' ? Response.json([]) : failure()
    if (method === 'DELETE') {
      if (fault === 'inactive') return failure()
      list = undefined
      records = []
      return new Response(null, { status: 204 })
    }
    if (method === 'PATCH') {
      if (fault === 'publish') return failure()
      Object.assign(list, inputBody)
      if (fault === 'lost-reply') return failure()
      return Response.json(fault === 'wrong-reply' ? { ...list, id: other } : list)
    }
  }
  if (table === 'mailing_list_records') {
    if (method === 'GET' || method === 'HEAD') {
      if (query.has('mailing_lists.created_by') && query.has('or')) {
        assert.equal(query.get('mailing_lists.created_by'), 'eq.' + owner)
        assert.equal(query.get('or'), '(status.neq.active,status.is.null)')
        assert.equal(query.has('mailing_lists.is_active'), false)
        return page([])
      }
      const offset = Number(query.get('offset'))
      if (offset === 500 && fault === 'page') return failure()
      if (offset === 500 && fault === 'during-read' && list) {
        records[500].zip_code = '00000'
        ;(list.metadata as Row).orderUploadStage = randomUUID()
      }
      if (query.has('mailing_lists.created_by')) {
        assert.equal(query.get('mailing_lists.created_by'), 'eq.' + owner)
        assert.equal(query.get('mailing_lists.is_active'), 'eq.true')
        assert.equal(query.get('mailing_lists.metadata->orderUploadStage'), 'is.null')
        return page([...records].reverse().map(row => ({ ...row,
          mailing_lists: list,
        })))
      }
      return page([...records].reverse())
    }
    if (method === 'POST' && list) {
      const batch: Row[] = inputBody
      if (fault === 'membership') member = other
      if (fault === 'renamed') list.name = 'Revised'
      if (fault === 'reassigned') list.team_id = other
      if (fault === 'new-stage') list.updated_at = new Date(Date.now() + 1000).toISOString()
      if (fault === 'empty-change') (list.metadata as Row).another = true
      if (['renamed', 'reassigned', 'empty', 'empty-change', 'new-stage'].includes(fault ?? '')) return failure()
      if (records.length && fault === 'interrupted') throw new Error('private network error')
      if ((records.length && fault === 'insert') || fault === 'inactive') return failure()
      const saved = fault === 'partial' ? batch.slice(1) : batch
      records.push(...saved.map(row => ({ ...row, status: 'active', id: randomUUID(), updated_at: new Date().toISOString(), is_valid: true, validation_errors: null })))
      if (fault !== 'legacy-db' && list.metadata) (list.metadata as Row).orderUploadStage = randomUUID()
      if (records.length === 501) {
        const lastRead = records[0] // Mock pages are reversed to check original source positions.
        if (fault === 'wrong-zip') lastRead.zip_code = '00123'
        if (fault === 'wrong-unit') lastRead.address_line2 = 'Unit 44'
        if (fault === 'duplicate') lastRead.metadata = records[1].metadata
        if (fault === 'unmapped') lastRead.additional_data = { Org: 'Example Co', Extra: 'New' }
        if (fault === 'invalid') lastRead.is_valid = false
        if (fault === 'errors') lastRead.validation_errors = ['fictional']
        if (fault === 'wrong-team') list.team_id = other
      }
      if (fault === 'ineligible') records[0].status = 'doNotContact'
      list.record_count = records.length + (fault === 'counter' ? 1 : 0)
      return new Response(null, { status: 201, headers: { 'Content-Range': '*/' + (exact ? saved.length : '*') } })
    }
  }
  if (table === 'accuzip_validation_jobs') {
    if (method === 'POST') {
      const id = randomUUID()
      job = { ...inputBody, id }
      return Response.json({ id })
    }
    if (method === 'PATCH' && job && matches(job)) {
      Object.assign(job, inputBody)
      return Response.json({ id: job.id })
    }
  }
  return failure()
}

const database = () => createClient('http://127.0.0.1:1', 'fixture', {
  global: { fetch: fetchRows }, auth: { persistSession: false, autoRefreshToken: false },
})

function stub(name: string, exports: unknown) {
  const id = require.resolve(name)
  require.cache[id] = { id, filename: id, loaded: true, exports } as NodeModule
}

function request(user?: string, data?: unknown) {
  return new NextRequest('http://localhost/api/orders/upload-list', {
    headers: user ? { authorization: 'Bearer ' + user } : {},
    method: data === undefined ? 'GET' : 'POST',
    body: typeof data === 'string' ? data : JSON.stringify(data),
  })
}

async function reload(user: string) {
  const body = {
    listData: { source: 'saved_list', mailingListId: listId, expectedCount: rows.length },
    columnMapping: { address: 'Street', city: 'Town', state: 'Region', zipCode: 'Postal' },
  }
  return handleValidationRequest(request(user, body), user, database, async () => {
    throw Error('Unexpected validation provider call')
  }, {
    NODE_ENV: 'test', ACCUZIP_SKIP_VALIDATION: 'true', NEXT_PUBLIC_SUPABASE_URL: 'http://localhost',
    STRIPE_SECRET_KEY: 'sk_test_fixture', NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: 'pk_test_fixture',
  })
}

async function run() {
  const auth = { getUser: (id?: string) => ({ data: { user: id ? { id } : null } }) }
  stub('@/utils/supabase/service', { createClient: database, createServiceClient: () => ({ auth }) })
  stub('@/utils/supabase/server', { createClient: () => ({ auth }) })
  const { GET, POST } = await import('@/app/api/orders/upload-list/route')
  const get = (id: string) => GET(request(id), undefined).then(res => res.json())
  const save = (value: unknown) => POST(request(owner, value), undefined)
  for (const [api, input] of [[GET, undefined], [POST, upload]] as const) {
    const denied = await api(request(undefined, input), undefined)
    assert.equal(denied.status, 401)
    assert.equal(denied.headers.get('cache-control'), 'private, no-store')
    const different = request(owner, input)
    different.headers.set('X-YLS-Viewer', other)
    const changed = await api(different, undefined)
    assert.equal(changed.status, 409)
    assert.equal(changed.headers.get('cache-control'), 'private, no-store')
    assert.deepEqual(Object.keys(await changed.json()), ['error'])
  }
  let invalidIndex = 0
  for (const data of [
    { ...upload, rows: [{ ...rows[0], STREET: 'second address' }] },
    { ...upload, rows: [{ ...rows[0], 'Ｏｒｇ': 'different' }] },
    { ...upload, rows: [{ ...rows[0], Given: 'Jo\uFFFD' }] },
    { ...upload, rows: [{ ...rows[0], '': 'UNIT 5' }] },
    { ...upload, rows: [{ ...rows[0], '\u200BPostal': 'other' }] },
    // Build a literal JSON key even when this test compiles to ES5.
    { ...upload, rows: [Object.fromEntries([...Object.entries(rows[0]), ['__proto__', 'invalid']])] },
    { ...upload, rows: [rows[0], { ...rows[1], extraField: 'shifting headings' }] },
    { ...upload, mappedFields: {} }, '{', { ...upload, rows: [] },
    { ...upload, mappedFields: { ...mapping, first_name: null } },
    { ...upload, mappedFields: { ...mapping, state: ' ' } },
    { ...upload, mappedFields: { ...mapping, city: 'Street' } },
    { ...upload, mappedFields: { ...mapping, zip_code: 'Unlisted' } },
    { ...upload, rows: [rows[0], { ...rows[1], Postal: undefined }] },
    { ...upload, rows: [{ ...rows[0], Street: { nested: true } }] },
  ]) {
    const response = await save(data)
    assert.equal(response.status, 400, 'Rejected upload sample ' + ++invalidIndex)
    assert.deepEqual(await response.json(), { error: 'Invalid request' })
  }
  assert.deepEqual(calls, [])

  for (fault of ['insert', 'partial', 'count', 'counter', 'ineligible', 'publish', 'interrupted', 'inactive'] as const) {
    list = undefined
    records = []
    const response = await save(upload)
    assert.equal(response.status, 500, fault)
    assert.doesNotMatch(await response.text(), /private|Example/)
    assert.deepEqual(await get(owner), { lists: [] }, fault)
    if (fault === 'inactive') assert.equal((await reload(owner)).status, 404)
    if (fault === 'insert' || fault === 'partial' || fault === 'interrupted') assert.ok(records.length > 0, fault)
    if (fault === 'ineligible') assert.equal(records[0].status, 'doNotContact')
  }

  for (fault of ['empty', 'renamed', 'reassigned', 'new-stage', 'empty-change'] as const) {
    list = undefined
    records = []
    assert.equal((await save({ ...upload, uploadId: randomUUID() })).status, 500)
    assert.equal(list === undefined, fault === 'empty', fault)
    assert.deepEqual(await get(owner), { lists: [] })
  }

  for (fault of ['wrong-zip', 'wrong-unit', 'duplicate', 'unmapped', 'invalid', 'errors', 'legacy-db',
    'page', 'during-read', 'during-save', 'wrong-team', 'membership'] as const) {
    member = team
    list = undefined
    records = []
    calls.length = 0
    const selected = { ...upload, uploadId: randomUUID() }
    const response = await save(selected)
    assert.equal(response.status, 409, fault)
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
    assert.doesNotMatch(await response.text(), /private|Example|00000|mailingListId/)
    assert.equal(records.length, 501)
    assert.deepEqual(await get(owner), { lists: [] })
    assert.deepEqual(await get(other), { lists: [] })
    assert.equal((await save(selected)).status, 409)
    assert.equal(calls.filter(call => call === 'POST mailing_list_records').length, 2)
    assert.equal(calls.filter(call => call === 'DELETE mailing_lists').length, 0)
  }
  member = team
  for (const kind of ['wrong-reply', 'lost-reply'] as const) {
    list = undefined
    records = []
    calls.length = 0
    const selected = { ...upload, uploadId: randomUUID() }
    fault = kind
    assert.equal((await save(selected)).status, kind === 'wrong-reply' ? 409 : 500)
    fault = undefined
    const result = await save(selected)
    assert.equal(result.status, 200)
    assert.equal((await get(owner)).lists.length, 1)
    assert.equal(records.length, 501)
    assert.equal(calls.filter(call => call === 'POST mailing_list_records').length, 2)
    assert.equal(calls.filter(call => call === 'DELETE mailing_lists').length, 0)
  }

  fault = undefined
  list = undefined
  records = []
  calls.length = 0
  const response = await save(upload)
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { mailingListId: listId, name: upload.name, recordCount: 501 })
  assert.equal(calls.filter(call => call === 'POST mailing_list_records').length, 2)
  assert.equal((list as Row | undefined)?.created_by, owner)
  assert.equal((list as Row | undefined)?.team_id, team)
  assert.deepEqual(await get(other), { lists: [] })
  assert.deepEqual(await get(owner), { lists: [{ id: listId, name: upload.name }] })
  assert.equal((await reload(other)).status, 404)
  assert.equal((await reload(owner)).status, 200)
  const parent = list as Row | undefined
  assert.ok(parent)
  const meta = parent.metadata
  for (const marker of ['pending', randomUUID(), null]) {
    parent.metadata = { orderUploadStage: marker }
    assert.deepEqual(await get(owner), { lists: [] })
    assert.equal((await reload(owner)).status, 404)
  }
  parent.metadata = meta
  const saved = job?.records_data as Row[]
  assert.equal(saved.length, rows.length)
  assert.deepEqual(saved.map(row => row.address_line_1), rows.map(row => row.Street))
  assert.equal(saved[0].zip, '01234')
  assert.equal(saved[0].first_name, '')
  assert.equal(saved[0].address_line_2, 'Apt 02')
  assert.equal(saved[500].zip, '01234-5678')
  assert.equal(saved[500].company, 'Example Co')
  assert.equal((records[0].additional_data as Row).Extra, 'Unmapped')
  // Non-selected names and unit columns are retained privately, never
  // treated as substitutes for a selected field with a blank value.
  for (const selected of [true, false]) {
    list = undefined
    records = []
    job = undefined
    const next = {
      ...upload,
      mappedFields: { ...mapping, company: selected ? 'Org' : null, address_line_2: null },
      rows: rows.map((row, i) => ({ ...row, Given: 'Áine & Jo', Family: "O'Neill, Jr.",
        Org: i === 0 ? '' : 'Group "Two", LLC', company: 'Unselected group', address_line_2: 'UNIT 09' })),
    }
    assert.equal((await save(next)).status, 200)
    assert.equal((await reload(other)).status, 404)
    assert.equal((await reload(owner)).status, 200)
    const reloaded = (job as Row | undefined)?.records_data as Row[]
    assert.equal(reloaded.length, 501)
    assert.equal(reloaded[500].first_name, 'Áine & Jo')
    assert.equal(reloaded[500].last_name, "O'Neill, Jr.")
    assert.equal(reloaded[500].zip, '01234-5678')
    assert.equal(reloaded[0].company, '')
    assert.equal(reloaded[500].company, selected ? 'Group "Two", LLC' : '')
    assert.ok(reloaded.every(row => row.address_line_2 === ''))
    assert.doesNotMatch(JSON.stringify(reloaded), /Unselected group|UNIT 09/)
    assert.equal((records[500].additional_data as Row).company, 'Unselected group')
    assert.equal((records[500].additional_data as Row).address_line_2, 'UNIT 09')
    const original = records[500].metadata as Row
    for (const broken of [{ ...original, uploadRow: 0 }, { ...original, uploadRow: -1 },
      { ...original, uploadCompany: 'company' }, { uploadRow: 500 }, null]) {
      records[500].metadata = broken
      assert.equal((await reload(owner)).status, 409)
    }
    records[500].metadata = original
    assert.equal((await reload(owner)).status, 200)
  }
  // The server finished publishing, but the browser lost the confirmation.
  list = undefined
  records = []
  calls.length = 0
  const attempt = { ...upload, uploadId: randomUUID() }
  const first = await save(attempt)
  const original = await first.json()
  assert.equal(first.status, 200)
  assert.notEqual(original.mailingListId, attempt.uploadId)
  const retry = await save(attempt)
  assert.equal(retry.status, 200)
  assert.deepEqual(await retry.json(), original)
  assert.equal(records.length, rows.length)
  assert.equal(calls.filter(call => call === 'POST mailing_list_records').length, 2)
  assert.equal((await save({ ...attempt, uploadId: 'not-an-id' })).status, 400)
  const conflict = async (data: unknown, user = owner) => {
    const result = await POST(request(user, data), undefined)
    assert.equal(result.status, 409)
    assert.doesNotMatch(await result.text(), /private|Example|01234|mailingListId/)
  }
  member = other
  await conflict(attempt)
  member = team
  await conflict(attempt, other)
  await conflict({ ...attempt, name: 'Second list' })
  await conflict({ ...attempt, mappedFields: { ...mapping, company: null } })
  await conflict({ ...attempt, rows: [...rows].reverse() })
  await conflict({ ...attempt, rows: rows.slice(1) })
  await conflict({ ...attempt, rows: rows.map(row => ({ ...row, Extra: 'Changed' })) })
  const liveList = list as Row | undefined
  assert.ok(liveList)
  for (const change of [{ record_count: 500 }, { is_active: false }, { team_id: other },
    { source_type: 'manual' }, { metadata: null }]) {
    const snapshot = { ...liveList }
    Object.assign(liveList, change)
    await conflict(attempt)
    Object.assign(liveList, snapshot)
  }
  const last = records[500]
  for (const change of [{ address_line2: 'New unit' }, { first_name: '' }, { status: 'excluded' },
    { additional_data: {} }, { metadata: records[0].metadata }, { modified_by: owner },
    { updated_at: new Date(Date.now() + 1000).toISOString() }]) {
    records[500] = { ...last, ...change }
    await conflict(attempt)
  }
  records[500] = last
  assert.deepEqual(await (await save(attempt)).json(), original)
  assert.equal(calls.filter(call => call === 'POST mailing_list_records').length, 2)
  assert.equal(calls.filter(call => call === 'DELETE mailing_lists').length, 0)
  console.log('Verified upload and reload')
}

run().catch(error => { console.error(error); process.exitCode = 1 })
