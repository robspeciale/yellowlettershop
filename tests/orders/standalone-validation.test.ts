import { strict as assert } from 'node:assert'
import { NextRequest } from 'next/server'
import { register } from 'tsconfig-paths'
import { GET, POST } from '@/app/api/validation/address/route'

describe('Deferred standalone address validation', () => {
  const address = { address: '1 Example Road', city: 'Boston', state: 'MA', zipCode: '02108' }
  const url = 'http://localhost/api/validation/address'

  async function expectUnavailable(handler: (request: Request) => Promise<Response>, request: Request) {
    const response = await handler(request)
    assert.equal(request.bodyUsed, false)
    await checkError(response)
  }

  async function checkError(response: Response) {
    assert.equal(response.status, 503)
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
    assert.deepEqual(await response.json(), {
      code: 'STANDALONE_VALIDATION_UNAVAILABLE',
      error: 'Standalone address validation is unavailable.',
    })
  }

  it('returns no simulated postal result for direct GET requests', async () => {
    await expectUnavailable(GET, new Request(url + '?' + new URLSearchParams(address)))
    await expectUnavailable(GET, new Request(url))
  })

  it('refuses single, batch and malformed POST requests without reading addresses', async () => {
    for (const body of [JSON.stringify({ address }), JSON.stringify({ addresses: [address, address] }), '{']) {
      await expectUnavailable(POST, new Request(url, { method: 'POST', body }))
    }
  })

  describe('Standalone imports and background jobs', () => {
    const unavailable = {
      code: 'STANDALONE_IMPORT_UNAVAILABLE',
      error: 'Standalone spreadsheet imports are unavailable.',
    }
    const spreadsheet = {
      listId: 'list', columnMappings: Object.fromEntries(Object.keys(address).map(key => [key, key])),
      parsedData: { headers: Object.keys(address), allRows: Array(101).fill(Object.values(address)) },
    }
    const post = (value: unknown) => new NextRequest(url, { method: 'POST', body: JSON.stringify(value) })
    const originals = new Map<string, NodeModule | undefined>()
    let unregister: () => void
    let signedIn = false
    let calls: string[] = []
    let jobs: string[] = []
    let jobsRoute: typeof import('@/app/api/jobs/route')
    let queue: typeof import('@/lib/jobs/job-queue')

    function isolate(name: string, exports?: unknown) {
      const id = require.resolve(name)
      if (!originals.has(id)) originals.set(id, require.cache[id])
      if (exports) require.cache[id] = { id, filename: id, loaded: true, exports } as NodeModule
      else delete require.cache[id]
    }

    before(async () => {
      unregister = register({ baseUrl: process.cwd(), paths: {
        'server-only': ['node_modules/next/dist/compiled/server-only/empty.js'],
      } })
      const client = () => ({
        auth: { getUser: () => ({ data: { user: signedIn ? { id: 'owner' } : null } }) },
        from: () => { calls.push('database'); throw new Error('Unexpected query') },
      })
      isolate('@/lib/supabase/server', { createSupabaseServerClient: client })
      isolate('@/utils/supabase/server', { createClient: client, createServerClient: client })
      isolate('@/utils/supabase/client', { createClient: client })
      isolate('@/lib/supabase/mailing-lists-extended/csv')
      isolate('@/lib/supabase/server-mailing-lists-extended')
      isolate('@/lib/supabase/mailing-lists')
      isolate('@/utils/supabase/service', { createClient: client })
      isolate('@/lib/auth/middleware')
      isolate('@/lib/mailing-lists/paused-routes')
      isolate('@/lib/mailing-lists/standalone-import')
      isolate('@/lib/system/batch-limits', {
        reserveBatchSlot: () => calls.push('reserve'),
        checkBatchProcessingAllowed: () => calls.push('batch'),
      })
      isolate('@/lib/validation/address-validation', { validateAddressBatch: () => calls.push('postal') })
      isolate('@/lib/jobs/job-queue')
      queue = await import('@/lib/jobs/job-queue')
      isolate('@/lib/jobs/job-queue', {
        createJob(type: string) {
          jobs.push(type)
          return { id: 'fixture', type, status: 'pending', progress: 0 }
        },
      })
      isolate('@/app/api/jobs/route')
      isolate('@/app/api/mailing-lists/csv-import/route')
      isolate('@/app/api/mailing-lists/import-spreadsheet/route')
      isolate('@/app/api/mailing-lists/import-spreadsheet-async/route')
      jobsRoute = await import('@/app/api/jobs/route')
    })

    beforeEach(() => {
      signedIn = false
      calls = []
      jobs = []
    })

    after(() => {
      for (const [id, original] of originals) {
        if (original) require.cache[id] = original
        else delete require.cache[id]
      }
      unregister()
    })

    async function checkImport(response: Response) {
      assert.equal(response.status, 503)
      assert.equal(response.headers.get('cache-control'), 'private, no-store')
      assert.deepEqual(await response.json(), unavailable)
    }

    it('holds the older bulk helpers without inspecting or saving rows', async () => {
      const helpers = [
        (await import('@/lib/supabase/mailing-lists-extended/csv')).bulkImportRecords,
        (await import('@/lib/supabase/server-mailing-lists-extended')).bulkImportRecords,
        (await import('@/lib/supabase/mailing-lists')).bulkImportRecords,
      ]
      signedIn = true
      const rows = new Proxy([{ first_name: 'Fictional' }], {
        get() { calls.push('row data'); throw Error('Unexpected row access') },
      })
      for (const save of helpers) {
        await assert.rejects(save('saved-list', rows), { message: unavailable.error })
      }
      assert.deepEqual(calls, [])
    })

    it('blocks standalone CSV before the first write, count change or validation claim', async () => {
      const csv = await import('@/app/api/mailing-lists/csv-import/route')
      const records = Array.from({ length: 101 }, (_, i) => ({
        first_name: 'Fictional-' + i, zip_code: '01234', is_valid: true,
      }))
      const send = (body: string) => new NextRequest('http://localhost/api/mailing-lists/csv-import', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body,
      })
      for (const body of [
        JSON.stringify({ listId: 'saved-list', records, deduplicationField: 'first_name' }),
        JSON.stringify({ listId: '', records }), '{}', '{',
      ]) {
        signedIn = false
        const guest = send(body)
        assert.equal((await csv.POST(guest, {})).status, 401)
        assert.equal(guest.bodyUsed, false)
        signedIn = true
        const owner = send(body)
        await checkImport(await csv.POST(owner, {}))
        assert.equal(owner.bodyUsed, false)
      }
      assert.deepEqual(calls, [])
      assert.deepEqual(jobs, [])
    })

    it('blocks both standalone spreadsheet routes without reading new or existing list rows', async () => {
      const sync = await import('@/app/api/mailing-lists/import-spreadsheet/route')
      const asyncRoute = await import('@/app/api/mailing-lists/import-spreadsheet-async/route')
      for (const route of [sync, asyncRoute]) {
        signedIn = false
        const request = post(spreadsheet)
        assert.equal((await route.POST(request, {})).status, 401)
        assert.equal(request.bodyUsed, false)
        signedIn = true
        for (const body of [spreadsheet, { ...spreadsheet, isNewList: true, listName: 'Fixture' }, {}]) {
          const upload = post(body)
          await checkImport(await route.POST(upload, {}))
          assert.equal(upload.bodyUsed, false)
        }
      }
      assert.deepEqual(jobs, [])
      assert.deepEqual(calls, [])
    })

    it('rejects direct import and postal jobs and unknown types before queueing', async () => {
      const check = { type: 'validate_addresses', data: { addresses: [address] } }
      const upload = { type: 'import_spreadsheet', data: spreadsheet }
      assert.equal((await jobsRoute.POST(post(check))).status, 401)
      assert.equal((await jobsRoute.POST(post(upload))).status, 401)
      signedIn = true
      await checkError(await jobsRoute.POST(post(check)))
      await checkImport(await jobsRoute.POST(post(upload)))
      for (const type of ['unknown', 'import_spreadsheet ', null, ['import_spreadsheet']]) {
        assert.equal((await jobsRoute.POST(post({ type }))).status, 400)
      }
      assert.deepEqual(jobs, [])
      assert.deepEqual(calls, [])
    })

    const simulatedJobs = ['bulk_update', 'duplicate_detection', 'validate_emails', 'export_records'] as const
    it('holds simulated list jobs before trusting inputs or queueing work', async () => {
      for (const type of simulatedJobs) {
        const body = { type, data: { records: [address], recordIds: ['Fictional'], emails: ['private'] } }
        signedIn = false
        const guest = post(body)
        assert.equal((await jobsRoute.POST(guest)).status, 401)
        assert.equal(guest.bodyUsed, false)
        signedIn = true
        for (const attempt of [body, { type }, body]) {
          const reply = await jobsRoute.POST(post(attempt))
          assert.equal(reply.status, 503)
          assert.equal(reply.headers.get('cache-control'), 'private, no-store')
          const answer = await reply.json()
          assert.equal(answer.code, 'STANDALONE_JOB_UNAVAILABLE')
          assert.deepEqual(Object.keys(answer).sort(), ['code', 'error'])
          assert.doesNotMatch(answer.error, /Fictional|private|Example Road/)
        }
      }
      assert.deepEqual(jobs, [])
      assert.deepEqual(calls, [])
    })

    it('refuses deferred work before the queue writes to storage', async () => {
      await assert.rejects(queue.createJob('import_spreadsheet', spreadsheet, 'owner'), { message: unavailable.error })
      await assert.rejects(queue.createJob('validate_addresses', {}, 'owner'), /Standalone address validation/)
      const payload = new Proxy({}, { get() { calls.push('payload'); throw Error('Unexpected data access') } })
      for (const type of simulatedJobs) {
        await assert.rejects(queue.createJob(type, payload, 'owner'), /background task is unavailable/)
      }
      await assert.rejects(queue.createJob('unknown' as never, payload, 'owner'), /background task is unavailable/)
      assert.deepEqual(calls, [])
    })

    it('rejects delayed writer, listener and cleanup calls without touching stored evidence', async () => {
      const id = 'job_1'
      const hold = /background task is unavailable/
      await assert.rejects(queue.startJob(id), hold)
      await assert.rejects(queue.updateJobProgress(id, 100), hold)
      await assert.rejects(queue.completeJob(id, { updated: 10 }), hold)
      await assert.rejects(queue.failJob(id, 'Private detail'), hold)
      await assert.rejects(queue.cleanupOldJobs(0), hold)
      assert.throws(() => queue.onJobUpdate(id, () => calls.push('callback')), hold)
      assert.deepEqual(calls, [])
    })
  })
})
