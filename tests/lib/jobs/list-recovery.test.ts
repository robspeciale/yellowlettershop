import { strict as assert } from 'node:assert'
import { after, afterEach, before, beforeEach, describe, it } from 'mocha'
import { NextRequest } from 'next/server'
import { register } from 'tsconfig-paths'
import { deferredJob } from '@/lib/jobs/deferred-jobs'
import type { JobRecord, JobType } from '@/lib/jobs/job-mappers'

const owner = '00000000-0000-4000-8000-000000000001'
const neighbor = '00000000-0000-4000-8000-000000000002'
const created = '2026-12-01T00:00:00Z'
const id = 'job_1234567890_abc'
const url = 'http://localhost/api/jobs'
const types: JobType[] = ['bulk_update', 'duplicate_detection', 'validate_emails', 'export_records',
  'import_spreadsheet', 'validate_addresses']
type Saved = JobRecord & { error: string | null; result: unknown }

function seed(overrides: Partial<Saved> = {}): Saved {
  const row: Saved = {
    id, user_id: owner, type: 'bulk_update', status: 'pending', created_at: created, progress: 0,
    error: null, result: null,
    started_at: null, completed_at: null, ...overrides,
  }
  for (const field of ['data', 'metadata']) {
    Object.defineProperty(row, field, { get() { throw Error('Unexpected private field') } })
  }
  return row
}

describe('Saved list job recovery', () => {
  const originals = new Map<string, NodeModule | undefined>()
  let unregister: () => void
  let collection: typeof import('@/app/api/jobs/route')
  let detail: typeof import('@/app/api/jobs/[jobId]/route')
  let processor: typeof import('@/lib/jobs/job-processors')
  let login: string | null
  let rows: Saved[]
  let reads: string[], released: string[], violations: string[]
  let mutations: number
  let afterRead: (() => void) | undefined
  let beforeWrite: (() => void) | undefined
  let issue: 'wrong-owner' | 'partial' | 'lost' | 'invalid' | 'read' | 'none'

  function isolate(name: string, exports?: object) {
    const filename = require.resolve(name)
    originals.set(filename, require.cache[filename])
    if (exports) require.cache[filename] = { id: filename, filename, loaded: true, exports } as NodeModule
    else delete require.cache[filename]
  }

  // The fake applies every supplied filter to the current rows at commit time.
  // Track invalid requests separately so that an expected error cannot mask one.
  function check(condition: boolean, label: string) {
    if (!condition) violations.push(label)
  }
  function client(identity: () => Promise<string | null>, service = false) {
    return {
      auth: { getUser: async (token?: string) => {
        const account = service ? (token === 'fictional' ? neighbor : null) : await identity()
        return { data: { user: account ? { id: account } : null }, error: null }
      } },
      from(table: string) {
        check(table === 'background_jobs', 'Unexpected table')
        const filters = new Map<string, unknown>()
        let patch: Partial<Saved> | undefined
        let selected = false, exact = false
        async function execute(single: boolean) {
          const account = await identity()
          check(selected && (single || exact), 'Missing projection or count')
          if (!service) check(!!account && filters.get('user_id') === account, 'Missing owner scope')
          if (single) check(filters.has('id'), 'Missing job id')
          if (patch) {
            check(service && filters.has('type') && filters.has('user_id') && filters.has('created_at') &&
              filters.get('status') === 'pending' && filters.get('started_at') === null &&
              filters.get('completed_at') === null && filters.get('progress') === 0 &&
              filters.get('result') === null && filters.get('error') === null, 'Unguarded transition')
            beforeWrite?.()
          } else {
            if (service) check(filters.get('status') === 'pending', 'Unscoped service read')
            reads.push(service ? 'worker' : String(account))
            if (issue === 'read') return { error: Error('Private database details') }
          }
          const matched = rows.filter(row => [...filters].every(([key, value]) => row[key as keyof Saved] === value))
          const row = matched[0]
          if (patch && row) {
            mutations++
            Object.assign(row, patch)
            if (issue === 'lost') throw Error('Private lost receipt')
            if (issue === 'invalid') return { data: seed({ ...row, id: 'job_43' }) }
          }
          const returned = matched.map(item => seed({
            ...item, user_id: issue === 'wrong-owner' ? neighbor : item.user_id,
          }))
          if (!patch) afterRead?.()
          return { data: single ? returned[0] ?? null : returned, count: returned.length + Number(issue === 'partial') }
        }
        return {
          select(fields: string, options?: { count: string }) {
            selected = fields === 'id,user_id,type,status,progress,created_at,started_at,completed_at'
            exact = options?.count === 'exact'
            return this
          },
          update(input: Partial<Saved>) {
            check(Object.keys(input).every(key => ['status', 'completed_at', 'error'].includes(key)) &&
              ['cancelled', 'failed'].includes(String(input.status)), 'Unexpected mutation')
            patch = input
            return this
          },
          eq(key: string, value: unknown) { filters.set(key, value); return this },
          is(key: string, value: null) { filters.set(key, value); return this },
          order() { return this },
          abortSignal(signal: AbortSignal) { signal.throwIfAborted(); return this },
          maybeSingle: () => execute(true),
          single: () => execute(true),
          then: (resolve: (value: unknown) => void, reject: (error: unknown) => void) =>
            execute(false).then(resolve, reject),
        }
      },
    }
  }

  before(async () => {
    unregister = register({ baseUrl: process.cwd(), paths: {
      'server-only': ['node_modules/next/dist/compiled/server-only/empty.js'],
    } })
    const cookie = () => client(async () => login)
    const service = () => client(async () => null, true)
    isolate('@/utils/supabase/server', { createClient: cookie, createServerClient: cookie })
    isolate('@/utils/supabase/service', { createClient: service, createServiceClient: service })
    isolate('@supabase/supabase-js', {
      createClient: (_url: string, _key: string, options: { accessToken(): Promise<string> }) =>
        client(async () => (await options.accessToken()) === 'fictional' ? neighbor : null),
    })
    isolate('@/lib/system/batch-limits', { releaseBatchSlot: (user: string) => released.push(user) })
    for (const name of ['@/lib/auth/middleware', '@/lib/mailing-lists/paused-routes',
      '@/lib/jobs/job-queue', '@/lib/jobs/job-processors', '@/app/api/jobs/route', '@/app/api/jobs/[jobId]/route']) {
      isolate(name)
    }
    collection = await import('@/app/api/jobs/route')
    detail = await import('@/app/api/jobs/[jobId]/route')
    processor = await import('@/lib/jobs/job-processors')
  })
  after(() => {
    for (const [filename, original] of originals) {
      if (original) require.cache[filename] = original
      else delete require.cache[filename]
    }
    unregister()
  })
  beforeEach(() => {
    login = owner
    rows = [seed(), seed({ id: 'job_2', user_id: neighbor })]
    reads = []
    released = []
    violations = []
    mutations = 0
    issue = 'none'
    afterRead = beforeWrite = undefined
  })
  afterEach(() => assert.deepEqual(violations, []))

  const request = (method = 'GET', token?: string, signal?: AbortSignal) => new NextRequest(url, {
    method, headers: token ? { Authorization: token } : {}, signal,
  })
  const params = (jobId: string) => ({ params: Promise.resolve({ jobId }) })
  const read = (jobId = id, token?: string) => detail.GET(request('GET', token), params(jobId))
  const cancel = (jobId = id, token?: string) => detail.DELETE(request('DELETE', token), params(jobId))
  async function answer(response: Response, status: number) {
    assert.equal(response.status, status)
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
    const content = await response.text()
    assert.doesNotMatch(content, /Private|user_id|metadata|progress|completed|result|success|fictional/)
    return JSON.parse(content)
  }

  it('requires a valid login and never substitutes a cookie for invalid bearer credentials', async () => {
    for (const token of [undefined, 'Bearer invalid', 'Bearer invalid, Bearer fictional']) {
      login = token ? owner : null
      await answer(await collection.GET(request('GET', token)), 401)
      await answer(await read(id, token), 401)
      await answer(await cancel(id, token), 401)
      const submission = request('POST', token)
      await answer(await collection.POST(submission), 401)
      assert.equal(submission.bodyUsed, false)
    }
    assert.equal(reads.length, 0)
    assert.equal(mutations, 0)
  })

  it('reports only the caller’s jobs, with no simulated success or private details', async () => {
    rows[0].status = 'completed'
    rows[0].error = 'Private original details'
    rows[0].result = { updated: 2000, email: 'Private' }
    rows[0].progress = 100
    const summary = { id, type: 'bulk_update', createdAt: created, status: 'review', verified: false, canCancel: false }
    assert.deepEqual(await answer(await collection.GET(request()), 200), { jobs: [summary] })
    assert.deepEqual(await answer(await read(), 200), { job: summary })
    const token = 'Bearer fictional'
    assert.equal((await answer(await read('job_2', token), 200)).job.id, 'job_2')
    assert.deepEqual(await answer(await read('job_2'), 404), await answer(await read('job_3'), 404))
    assert.deepEqual(await answer(await cancel('job_2'), 404), await answer(await cancel('job_3'), 404))
    await answer(await cancel(id, token), 404)
    await answer(await read('bad-id'), 400)
    assert.equal(mutations, 0)
    assert.equal(reads[2], neighbor)
    assert.equal((await answer(await cancel('job_2', token), 200)).job.status, 'cancelled')
    assert.deepEqual(released, [neighbor])
  })

  it('offers cancellation only after verifying that no private error or result exists', async () => {
    rows = [seed(), seed({ id: 'job_4', result: { updated: 5 } }), seed({ id: 'job_5', error: 'Private' })]
    const summaries = (await answer(await collection.GET(request()), 200)).jobs
    assert.deepEqual(summaries.map((row: { canCancel: boolean }) => row.canCancel), [true, false, false])
    for (const [index, row] of rows.entries()) {
      assert.deepEqual((await answer(await read(row.id), 200)).job, summaries[index])
      assert.equal(summaries[index].status, index === 0 ? 'held' : 'review')
    }
    assert.equal(mutations, 0)
  })

  it('withholds mixed, partial, duplicate and unavailable history', async () => {
    for (const fault of ['partial', 'wrong-owner', 'read'] as const) {
      issue = fault
      await answer(await collection.GET(request()), 503)
    }
    issue = 'wrong-owner'
    await answer(await read(), 503)
    await answer(await cancel(), 409)
    issue = 'none'
    rows.push(seed())
    await answer(await collection.GET(request()), 503)
    rows = []
    assert.deepEqual(await answer(await collection.GET(request()), 200), { jobs: [] })
    assert.equal(mutations, 0)
  })

  it('stops when login is revoked, changed or interrupted during an owner lookup', async () => {
    for (const next of [null, neighbor]) {
      afterRead = () => { login = next }
      login = owner
      await answer(await collection.GET(request()), 401)
      login = owner
      await answer(await read(), 401)
      login = owner
      await answer(await cancel(), 401)
    }
    login = owner
    const controller = new AbortController()
    afterRead = () => controller.abort()
    await answer(await detail.DELETE(request('DELETE', undefined, controller.signal), params(id)), 409)
    assert.equal(mutations, 0)
    assert.deepEqual(released, [])
  })

  it('fails previously queued work without reading a payload, dispatching or reporting success', async () => {
    for (const type of types) {
      rows = [seed({ type })]
      await processor.processJob(id)
      await processor.processJob(id)
      assert.equal(rows[0].status, 'failed')
      assert.equal(rows[0].error, deferredJob(type).error)
      assert.ok(rows[0].completed_at)
      assert.equal(rows[0].started_at, null)
      assert.equal((await answer(await read(), 200)).job.status, 'failed')
    }
    assert.equal(mutations, types.length)
    assert.equal(released.length, types.length)
  })

  it('preserves running, terminal and ambiguous rows, even when a queued worker resumes', async () => {
    for (const row of [seed({ status: 'running' }), seed({ status: 'completed' }), seed({ status: 'failed' }),
      seed({ started_at: created }), seed({ completed_at: created }), seed({ progress: 75 }),
      seed({ status: 'cancelled' }), seed({ error: 'Private' }), seed({ result: { updated: 50 } })]) {
      rows = [row]
      await processor.processJob(id)
      await answer(await cancel(), 409)
    }
    assert.equal(mutations, 0)
    assert.deepEqual(released, [])
  })

  it('cancels once across retries and a competing worker without deleting the record', async () => {
    const response = await answer(await cancel(), 200)
    assert.equal(response.job.status, 'cancelled')
    const stamp = rows[0].completed_at
    assert.ok(stamp)
    await processor.processJob(id)
    assert.deepEqual(await answer(await cancel(), 200), response)
    assert.equal(rows[0].completed_at, stamp)
    assert.equal(mutations, 1)
    assert.deepEqual(released, [owner])
  })

  it('accepts only one mutation from simultaneous cancellation requests', async () => {
    const replies = await Promise.all([cancel(), cancel()])
    assert.ok(replies.some(reply => reply.status === 200))
    for (const reply of replies) {
      assert.ok([200, 409].includes(reply.status))
      await answer(reply, reply.status)
    }
    assert.equal(rows[0].status, 'cancelled')
    assert.equal(mutations, 1)
    assert.deepEqual(released, [owner])
  })

  it('holds stale identities, replaced jobs and conflicting transitions at the write', async () => {
    for (const change of [{ user_id: neighbor }, { created_at: '2026-12-02T00:00:00Z' }, { type: 'validate_emails' },
      { status: 'running' }, { status: 'cancelled' }, { status: 'failed' }, { started_at: created },
      { progress: 1 }, { result: { updated: 50 } }, { error: 'Private' }]) {
      rows = [seed()]
      beforeWrite = () => { Object.assign(rows[0], change) }
      await answer(await cancel(), 409)
    }
    rows = [seed()]
    beforeWrite = () => { rows[0].status = 'cancelled' }
    await assert.rejects(processor.processJob(id), /unconfirmed/)
    assert.equal(rows[0].status, 'cancelled')
    assert.equal(mutations, 0)
    assert.deepEqual(released, [])
  })

  it('requires a matching receipt and recovers a lost response without repeating the change', async () => {
    for (const fault of ['invalid', 'lost'] as const) {
      rows = [seed()]
      issue = fault
      await answer(await cancel(), 409)
      assert.equal(rows[0].status, 'cancelled')
      issue = 'none'
      assert.equal((await answer(await read(), 200)).job.status, 'cancelled')
      await answer(await cancel(), 200)
    }
    assert.equal(mutations, 2)
    assert.deepEqual(released, [])
  })
})
