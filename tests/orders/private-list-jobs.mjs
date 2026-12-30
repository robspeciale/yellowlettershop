// Exercise the actual read and cancellation paths against a new database.
// The fixture binds cookie resolution to a local Auth session and replaces
// the service client, never the job queue, route or PostgREST queries.
import { createRequire } from 'node:module'
import { strict as assert } from 'node:assert'

const require = createRequire(import.meta.url)
const table = 'background_jobs'

export async function checkListJobs(fixture, session, other) {
  const { register } = require('tsconfig-paths')
  const unregister = register({ baseUrl: process.cwd(), paths: {
    'server-only': ['node_modules/next/dist/compiled/server-only/empty.js'],
  } })
  const original = new Map()
  function inject(name, exports) {
    const id = require.resolve(name)
    original.set(id, require.cache[id])
    if (exports) require.cache[id] = { id, filename: id, loaded: true, exports }
    else delete require.cache[id]
  }
  const released = []
  const owner = await fixture.asCustomer(session.access)
  const neighbor = await fixture.asCustomer(other.access)
  let active
  const cookie = () => ({
    auth: { getUser: () => active ? fixture.access.getUser(active.session.access) : { data: { user: null } } },
    from: name => active.identity.db.from(name),
  })
  try {
    const cases = [
      ['job_500', 'bulk_update', {}],
      ['job_501', 'duplicate_detection', {}],
      ['job_502', 'validate_emails', { progress: 1 }],
      ['job_503', 'export_records', { status: 'completed', progress: 100,
        result: { fileUrl: '/example.invalid/private' }, completed_at: new Date().toISOString() }],
      ['job_504', 'bulk_update', { error: 'Private interruption' }],
      ['job_505', 'duplicate_detection', { result: { sample: true } }],
    ]
    for (const [id, type, details] of cases) {
      const row = { id, user_id: owner.owner, type, data: { hidden: true }, metadata: { original: true }, ...details }
      assert.equal((await fixture.from(table).insert(row)).status, 201)
    }
    const selectIds = client => client.from(table).select('id')
    assert.equal((await selectIds(owner.db)).data?.length, cases.length)
    assert.equal((await selectIds(neighbor.db)).data?.length, 0)
    const anon = await selectIds(fixture.anonymous)
    assert.ok([401, 403].includes(anon.status) || anon.data?.length === 0)
    const regular = await owner.db.from(table).update({ status: 'completed' }).eq('id', 'job_500').select('id')
    assert.ok([401, 403].includes(regular.status) || regular.data?.length === 0)

    inject('@/utils/supabase/server', { createClient: cookie, createServerClient: cookie })
    inject('@/utils/supabase/service', { createClient: () => fixture, createServiceClient: () => fixture })
    inject('@/lib/system/batch-limits', { releaseBatchSlot: id => released.push(id) })
    for (const name of ['@/lib/auth/middleware', '@/lib/mailing-lists/paused-routes',
      '@/lib/jobs/job-queue', '@/lib/jobs/job-processors', '@/app/api/jobs/route', '@/app/api/jobs/[jobId]/route']) inject(name)
    const { NextRequest } = require('next/server')
    const index = require('@/app/api/jobs/route')
    const jobs = require('@/app/api/jobs/[jobId]/route')
    const { processJob } = require('@/lib/jobs/job-processors')
    const request = method => new NextRequest('http://127.0.0.1/api/jobs', { method })
    const call = (id, method = 'GET') => jobs[method](request(method), { params: Promise.resolve({ jobId: id }) })
    const cancel = id => call(id, 'DELETE')
    assert.equal((await call('job_500')).status, 401)
    active = { session: other, identity: neighbor }
    assert.equal((await call('job_500')).status, 404)
    assert.equal((await cancel('job_500')).status, 404)
    assert.equal((await call('job_599')).status, 404)
    active = { session, identity: owner }
    const response = await index.GET(request('GET'))
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store')
    const result = await response.json()
    assert.equal(result.jobs.length, cases.length)
    assert.ok(result.jobs.every(row => row.verified === false && row.status !== 'completed'))
    assert.doesNotMatch(JSON.stringify(result), /example\.invalid|Private interruption|hidden|original|fileUrl|progress|result/)
    assert.deepEqual(result.jobs.filter(row => row.canCancel).map(row => row.id).sort(), ['job_500', 'job_501'])
    const checkPartial = await (await call('job_505')).json()
    assert.equal(checkPartial.job.status, 'review')
    assert.equal(checkPartial.job.canCancel, false)
    const race = await Promise.all([cancel('job_500'), cancel('job_500')])
    assert.ok(race.some(reply => reply.status === 200))
    assert.ok(race.every(reply => [200, 409].includes(reply.status)))
    assert.equal((await cancel('job_500')).status, 200)
    await processJob('job_500')
    await processJob('job_501')
    await processJob('job_501')
    assert.deepEqual(released, [owner.owner, owner.owner])
    for (const [id] of cases.slice(2)) {
      assert.equal((await cancel(id)).status, 409)
      await processJob(id)
    }
    const saved = await fixture.from(table).select('id,status,progress,result,error,data,metadata').order('id')
    assert.equal(saved.data?.length, cases.length)
    assert.deepEqual(saved.data.map(row => row.status), ['cancelled', 'failed', 'pending', 'completed', 'pending', 'pending'])
    assert.ok(saved.data.every(row => row.data.hidden && row.metadata.original))
    for (const [index, entry] of cases.entries()) {
      for (const [field, value] of Object.entries(entry[2])) {
        if (field !== 'completed_at') assert.deepEqual(saved.data[index][field], value)
      }
    }
    assert.deepEqual(released, [owner.owner, owner.owner])
  } finally {
    for (const [id, old] of original) {
      if (old) require.cache[id] = old
      else delete require.cache[id]
    }
    unregister()
  }
}
