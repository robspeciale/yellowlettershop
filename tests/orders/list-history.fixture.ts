// Isolated process. All server, browser and transport dependencies are
// installed before loading any routes. No environment or network fallback.
import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { NextRequest } from 'next/server'
import { register } from 'tsconfig-paths'

const source = 'http://127.0.0.1:3010/api/'
const owner = randomUUID()
const other = randomUUID()
const list = randomUUID()
const record = randomUUID()
let session: string | null = null
let calls = 0
let network = 0
const user = (id: string | null) => ({ data: { user: id ? { id } : null }, error: id ? null : Error('Identity unavailable') })
const unexpected = () => { calls++; throw Error('No operation may start') }
function mock(name: string, replacement: object) {
  const id = require.resolve(name)
  require.cache[id] = { id, filename: id, loaded: true, exports: replacement } as NodeModule
}

async function run() {
  register({ baseUrl: process.cwd(), paths: { 'server-only': ['node_modules/next/dist/compiled/server-only/empty.js'] } })
  globalThis.fetch = async () => { network++; throw Error('No network') }
  let history: 'hidden' | 'available' | 'error' | 'foreign' | undefined
  let databaseAccount: string | null = null
  let reads = 0
  function versions(account: string | null, table: string) {
    if (!history || !account || table !== 'mailing_list_versions') return unexpected()
    reads++
    databaseAccount = account
    const filters: Record<string, unknown> = {}
    const ref = {
      select(columns: string) {
        assert.doesNotMatch(columns, /metadata|criteria|name|snapshot|description|\*/)
        return ref
      },
      eq(key: string, value: unknown) { filters[key] = value; return ref },
      order() { return ref },
      async abortSignal() {
        if (history === 'error') throw Error('Private database error')
        if (history === 'hidden') return { count: 0, data: [], error: null }
        assert.equal(filters['mailing_lists.created_by'], account)
        const data = [{
          version_number: 1, record_count: 19, created_at: '2026-05-01T00:00:00Z',
          mailing_list_id: list, mailing_lists: { id: list, created_by: history === 'foreign' ? randomUUID() : account, is_active: true },
          snapshot: ['Private'], metadata: 'Private',
        }]
        return { count: 1, data, error: null }
      },
    }
    return ref
  }
  let jobs: 'empty' | 'reported' | 'late' | 'wrong' | 'foreign' | 'lost' | undefined
  let cancellations = 0
  function fakeJob(account: string | null, table: string) {
    if (!jobs || !account || table !== 'bulk_operations') return unexpected()
    const row = {
      id: list, user_id: jobs === 'foreign' ? other : account, created_at: '2026-11-01T00:00:00Z',
      status: 'completed', type: 'delete_records', metadata: { names: ['Private'] }, success_count: 50,
    }
    const filters: Record<string, string> = {}
    function verify() { assert.equal(filters.user_id, account) }
    let changed = false
    return {
      update(input: { status: string }) {
        assert.equal(input.status, 'cancelled')
        changed = true
        if (jobs === 'reported') row.status = 'cancelled'
        return this
      },
      select(columns: string) {
        assert.doesNotMatch(columns, /metadata|success|count|snapshot|error|\*/)
        return this
      },
      eq(key: string, value: string) { filters[key] = value; return this },
      order() { return this },
      range() { verify(); return { data: jobs === 'empty' ? [] : [row] } },
      maybeSingle() { verify(); assert.equal(filters.id, list); return { data: jobs === 'empty' ? null : row } },
      single() {
        verify()
        assert.equal(changed, true)
        assert.equal(filters.id, list)
        assert.equal(filters.status, 'pending')
        cancellations++
        if (jobs === 'lost') throw Error('Private exception')
        if (jobs === 'late') return { data: null }
        return { data: row }
      },
    }
  }
  const db = { from: (table: string) => jobs ? fakeJob(session, table) : versions(session, table), rpc: unexpected, auth: { getUser: async () => user(session) } }
  const cookie = () => db
  mock('@/utils/supabase/client', { createClient: cookie })
  mock('@/utils/supabase/server', { createClient: cookie, createServerClient: cookie })
  mock('@/lib/supabase/server', { createSupabaseServerClient: cookie })
  mock('@/utils/supabase/service', { createServiceClient: () => ({
    ...db, auth: { getUser: async (token: string) => user(token === 'fictional' ? other : null) },
  }) })
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://history.invalid'
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'fictional'
  let tokenReads = 0
  mock('@supabase/supabase-js', { createClient: (_url: string, _key: string, options: { accessToken(): Promise<string> }) => {
    if (!history || !options?.accessToken) return unexpected()
    return { from: (table: string) => {
      const ref = versions(other, table)
      return { ...ref, select: (fields: string) => {
        ref.select(fields)
        const original = ref.abortSignal
        ref.abortSignal = async () => {
          assert.equal(await options.accessToken(), 'fictional')
          tokenReads++
          return original()
        }
        return ref
      } }
    } }
  } })
  const dedup = await import('@/app/api/mailing-lists/deduplicate/route')
  const restore = await import('@/app/api/mailing-lists/restore-version/route')
  const bulk = await import('@/app/api/bulk-operations/route')
  const tags = await import('@/app/api/tags/bulk/route')
  const job = await import('@/app/api/bulk-operations/[id]/route')
  const historyRoute = await import('@/app/api/mailing-lists/version-history/route')
  const requests: [string, (request: NextRequest) => Promise<Response>][] = [
    ['mailing-lists/deduplicate', dedup.POST], ['mailing-lists/restore-version', restore.POST],
    ['bulk-operations', bulk.POST], ['tags/bulk', tags.POST], ['bulk-operations/' + list, job.DELETE],
  ]
  for (const [path, action] of requests) {
    for (const mode of ['signed-out', 'invalid', 'ambiguous', 'cookie', 'token']) {
      session = mode === 'signed-out' ? null : owner
      const headers = new Headers({ 'Content-Type': 'application/json' })
      if (mode === 'invalid') headers.set('Authorization', 'Bearer old')
      if (mode === 'ambiguous') headers.set('Authorization', 'Bearer bad, Bearer fictional')
      if (mode === 'token') headers.set('Authorization', 'Bearer fictional')
      const allowed = mode === 'cookie' || mode === 'token'
      const targets = [
        { listId: list, versionId: 1, deduplicationField: 'email', options: { createBackup: false } },
        { listId: randomUUID(), recordIds: [record], action: 'add', tags: ['Test'] },
        { type: 'update_fields', recordIds: [record], updates: { status: 'active' } },
        { type: 'delete_records', recordIds: [record, record] },
      ]
      for (const body of [...targets.map(value => JSON.stringify(value)), '{', JSON.stringify(targets[0])]) {
        const request = new NextRequest(source + path, { method: action === job.DELETE ? 'DELETE' : 'POST', headers, body })
        const response = await action(request)
        assert.equal(response.status, allowed ? 503 : 401)
        assert.equal(request.bodyUsed, false)
        assert.equal(response.headers.get('cache-control'), 'private, no-store')
        const answer = await response.json()
        if (allowed) assert.equal(answer.code, 'LIST_CHANGE_UNAVAILABLE')
        assert.ok(!('success' in answer || 'removed' in answer || 'result' in answer))
        assert.doesNotMatch(JSON.stringify(answer), new RegExp(list + '|' + record + '|snapshot|metadata|old|fictional'))
      }
    }
  }
  session = null
  const url = source + 'mailing-lists/version-history?listId=' + list
  const get = (target: string, authorization?: string) => historyRoute.GET(new NextRequest(target, {
    headers: authorization ? { Authorization: authorization } : {},
  }))
  assert.equal((await get(url)).status, 401)
  session = owner
  assert.equal((await get(url, 'Bearer old')).status, 401)
  assert.equal((await get(url + '&listId=' + list)).status, 400)
  assert.equal((await get(url + '!')).status, 400)
  assert.equal(calls, 0)
  assert.equal(reads, 0)
  for (const mode of ['error', 'hidden', 'foreign'] as const) {
    history = mode
    const response = await get(url)
    assert.equal(response.status, 503)
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
    const reply = await response.json()
    assert.equal(reply.code, 'LIST_HISTORY_UNAVAILABLE')
    assert.doesNotMatch(JSON.stringify(reply), /Private|versions|snapshot/)
  }
  history = 'available'
  for (const authorization of [undefined, 'Bearer fictional']) {
    const response = await get(url, authorization)
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
    assert.equal(databaseAccount, authorization ? other : owner)
    const reply = await response.json()
    assert.equal(reply.canRestore, false)
    assert.deepEqual(reply.versions, [{ version_number: 1, record_count: 19, created_at: '2026-05-01T00:00:00Z' }])
    assert.doesNotMatch(JSON.stringify(reply), /Private|created_by|metadata|snapshot/)
  }
  assert.equal(reads, 5)
  const endpoint = source + 'bulk-operations'
  const params = { params: Promise.resolve({ id: list }) }
  const cancel = () => job.PATCH(new NextRequest(endpoint + '/' + list, {
    method: 'PATCH', body: JSON.stringify({ action: 'cancel' }),
  }), params)
  session = null
  assert.equal((await cancel()).status, 401)
  session = owner
  const unauth = new NextRequest(endpoint, { headers: { Authorization: 'Bearer old' } })
  assert.equal((await bulk.GET(unauth)).status, 401)
  assert.equal((await job.GET(unauth, params)).status, 401)
  assert.equal((await bulk.GET(new NextRequest(endpoint + '?limit=1&limit=2'))).status, 400)
  assert.equal((await job.PATCH(new NextRequest(endpoint + '/' + list, {
    method: 'PATCH', body: JSON.stringify({ action: 'cancel', userId: other }),
  }), params)).status, 400)
  const lookup = () => job.GET(new NextRequest(endpoint + '/' + list), params)
  jobs = 'empty'
  assert.equal((await lookup()).status, 404)
  jobs = 'foreign'
  assert.equal((await lookup()).status, 503)
  jobs = 'reported'
  for (const result of [await lookup(), await bulk.GET(new NextRequest(endpoint))]) {
    assert.equal(result.status, 200)
    assert.equal(result.headers.get('cache-control'), 'private, no-store')
    const body = await result.text()
    assert.match(body, /"verified":false/)
    assert.doesNotMatch(body, /Private|metadata|success|count|user_id/)
  }
  assert.equal(cancellations, 0)
  const cancelled = await cancel()
  assert.equal(cancelled.status, 200)
  assert.equal((await cancelled.json()).operation.status, 'cancelled')
  for (const mode of ['late','wrong','lost','foreign'] as const) {
    jobs = mode
    const interrupted = await cancel()
    assert.equal(interrupted.status, 409)
    assert.doesNotMatch(await interrupted.text(), /Private|metadata|success|cancelled/)
  }
  assert.equal(cancellations, 5)
  jobs = undefined
  console.log('Verified job reports and pending cancellation receipts')
  assert.equal(tokenReads, 1)
  history = undefined
  console.log('Verified signed-out, invalid, cookie and token requests')
  const reject = async (result: Promise<unknown>) =>
    assert.rejects(result, { message: 'LIST_CHANGE_UNAVAILABLE' })
  const legacy = await import('@/lib/supabase/version-history')
  const { createListVersion, restoreListVersion, deduplicateList } = await import('@/lib/supabase/mailing-lists-extended')
  for (const field of ['address_line1','full_name','phone','email','external_id'] as const) {
    await reject(deduplicateList(list, field, { keepStrategy: 'first', createBackup: true }))
    await reject(deduplicateList(list, field, { matchingStrategy: 'fuzzy', createBackup: false }))
  }
  await reject(createListVersion(list))
  await reject(restoreListVersion(list, 1))
  await reject(legacy.restoreFromSnapshot(list, randomUUID()))
  await reject(legacy.createSnapshot(list, 'manual'))
  await reject(legacy.logAction(list, 'restore'))
  await reject(legacy.getAuditLog(list))
  await reject(legacy.getRecordAuditLog(record))
  await assert.rejects(legacy.getVersionHistory(list))
  const changes = await import('@/lib/supabase/mailing-lists-with-history')
  await reject(changes.deleteMailingListWithHistory(list))
  await reject(changes.mergeMailingListsWithHistory(list, randomUUID()))
  await reject(changes.deduplicateRecordsWithHistory(list, [record]))
  await reject(changes.createMailingListWithHistory({ name: 'Sample' } as never))
  await reject(changes.importRecordsWithHistory(list, []))
  await reject(changes.updateMailingListWithHistory(list, { name: 'Sample' }))
  await reject(changes.updateRecordWithHistory(record, { status: 'active' }))
  const records = await import('@/lib/supabase/mailing-lists')
  await reject(records.deleteMailingList(list))
  await reject(records.deleteMailingListRecord(record))
  await reject(records.createMailingList({ name: 'Sample', description: '' }))
  await reject((await import('@/lib/supabase/server-mailing-lists')).createMailingList({ name: 'Sample', description: '' }))
  await reject(records.createMailingListRecord(list, {} as never))
  const scope = {
    db: db as unknown as NonNullable<Parameters<typeof records.updateMailingListRecord>[2]>['db'],
    owner, listId: list, listVersion: '2026-12-27T12:00:00Z', version: '2026-12-28T00:00:00Z', signal: new AbortController().signal,
  }
  await reject(records.deleteMailingList(list, scope))
  await reject(records.deleteMailingListRecord(record, scope))
  await assert.rejects(records.updateMailingList(list, { name: 'Missing session' }))
  await assert.rejects(records.updateMailingListRecord(record, { first_name: 'Missing session' }))
  for (const edit of [
    {}, { status: 'active' }, { status: 'other' }, { first_name: 'One', last_name: 'Two' },
    { mailing_list_id: list }, { id: randomUUID() }, { updated_at: scope.version }, { modified_by: other },
    { status: 'returnedMail', additional_data: {} },
  ]) await assert.rejects(records.updateMailingListRecord(record, edit as never, scope))
  await assert.rejects(records.updateMailingList(list, { record_count: 0 }, scope))
  await assert.rejects(records.updateMailingList(list, { name: '  ' }, scope))
  const service = (await import('@/lib/bulk-operations')).bulkOperationsService
  const tag = randomUUID()
  await reject(service.createBulkOperation(owner, 'delete_records', [record]))
  await reject(service.bulkDeleteRecords(owner, [record]))
  await reject(service.bulkUpdateRecords(owner, [record], { status: 'active' }))
  await reject(service.bulkAssignTags(owner, [record], [tag]))
  await reject(service.bulkRemoveTags(owner, [record], [tag]))
  const tagging = await import('@/lib/database/tag-optimization')
  await reject(tagging.bulkAddTags([record], [tag], owner))
  await reject(tagging.bulkRemoveTags([record], [tag], owner))
  await reject(tagging.cleanupUnusedTags(owner))
  await reject(service.updateOperationProgress(list, 2, 2, 0, 'completed'))
  const undo = await import('@/lib/version-history/undo-redo')
  const events = await import('@/lib/version-history/change-tracker')
  assert.deepEqual(await undo.getUndoRedoState(), { canUndo: false, canRedo: false })
  assert.equal(await undo.undoLastChange(), false)
  assert.equal(await undo.redoLastChange(), false)
  for (const type of ['mailing_list', 'mailing_list_record']) {
    await reject(events.createSnapshot(type, list, { recipient: 'Private' }))
  }
  const tagService = await import('@/lib/tag-system')
  await reject(tagService.assignTagToRecord(record, tag))
  await reject(tagService.removeTagFromRecord(record, tag))
  await reject(tagService.ensureRequiredTagsForRecord(record, list))
  await reject(tagService.updateRecordTagValue(record, tag, 'example'))
  await reject(tagService.bulkAssignTagToRecords([record], tag))
  await reject(records.addTagToRecord(record, tag))
  await reject(records.removeTagFromRecord(record, tag))
  console.log('Verified paused list operations')
  assert.equal(calls, 0)
  assert.equal(network, 0)
  console.log('No unexpected queries or network calls')
}

void run().catch(error => {
  console.error(error?.name, error?.stack?.match(/list-history\.fixture\.ts:\d+:\d+/)?.[0] ?? 'local fixture')
  process.exitCode = 1
})
