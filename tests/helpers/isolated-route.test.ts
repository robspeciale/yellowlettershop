import { describe, it } from 'mocha'
import { strict as assert } from 'node:assert'
import { loadIsolatedRoute } from './isolated-route'
import { createRecordingSupabase, fakeAuth, fakeNextServer, jsonRequest } from './checkout-fakes'

const fixturePath = 'tests/helpers/isolated-route.fixture.ts'
const fixtureModules = { './checkout-fakes': { createRecordingSupabase: 'stubbed' } }

interface Fixture {
  dependency: unknown
  environmentKeys: string[]
  testEnvironment: string | undefined
  state: { value: number }
  timestamp: string
  now: number
  explicitDate: string
  requestNetwork(): unknown
  loadDependency(name: string): Promise<unknown>
  timerType(): string
}

describe('isolated route loader safety', () => {
  it('compiles the target source and uses only the supplied import', () => {
    const loaded = loadIsolatedRoute<Fixture>(fixturePath, fixtureModules)
    assert.equal(loaded.dependency, 'stubbed')
  })

  it('rejects an import that the caller did not map', () => {
    assert.throws(() => loadIsolatedRoute(fixturePath, {}), /explicitly stubbed: .\/checkout-fakes/)
  })

  it('does not resolve unmapped modules or inherited map properties', async () => {
    const loaded = loadIsolatedRoute<Fixture>(fixturePath, fixtureModules)
    for (const moduleName of ['node:fs', 'stripe', 'toString']) {
      await assert.rejects(loaded.loadDependency(moduleName), /explicitly stubbed/)
    }
    const inherited = Object.create(fixtureModules) as Record<string, unknown>
    assert.throws(() => loadIsolatedRoute(fixturePath, inherited), /explicitly stubbed/)
  })

  it('refuses target paths outside the project before reading them', () => {
    assert.throws(() => loadIsolatedRoute('../outside.ts', {}), /inside the current project/)
  })

  it('refuses mapped local imports outside the project', async () => {
    const external = '@/../outside'
    const loaded = loadIsolatedRoute<Fixture>(fixturePath, { ...fixtureModules, [external]: {} })
    await assert.rejects(loaded.loadDependency(external), /inside the current project/)
  })

  it('never inherits the host environment or timer functions', () => {
    const loaded = loadIsolatedRoute<Fixture>(fixturePath, fixtureModules)
    assert.equal(loaded.environmentKeys.length, 0)
    assert.equal(loaded.testEnvironment, undefined)
    assert.equal(loaded.timerType(), 'undefined')
    const configured = loadIsolatedRoute<Fixture>(fixturePath, fixtureModules, {
      env: { ROUTE_TEST_VALUE: 'fake-value' },
    })
    assert.equal(configured.testEnvironment, 'fake-value')
    assert.deepEqual(Array.from(configured.environmentKeys), ['ROUTE_TEST_VALUE'])
  })

  it('blocks network calls without changing the host fetch function', () => {
    const originalFetch = fetch
    const loaded = loadIsolatedRoute<Fixture>(fixturePath, fixtureModules)
    assert.throws(() => loaded.requestNetwork(), /Network access is disabled/)
    assert.equal(fetch, originalFetch)
  })

  it('can fix route timestamps without changing the host Date constructor', () => {
    const originalDate = Date
    const now = Date.parse('2026-08-30T12:00:00Z')
    const loaded = loadIsolatedRoute<Fixture>(fixturePath, fixtureModules, { now })
    assert.equal(loaded.timestamp, '2026-08-30T12:00:00.000Z')
    assert.equal(loaded.now, now)
    assert.equal(loaded.explicitDate, '2020-01-01T00:00:00.000Z')
    assert.equal(Date, originalDate)
    assert.throws(() => loadIsolatedRoute(fixturePath, fixtureModules, { now: NaN }), /valid timestamp/)
  })

  it('uses a fresh module and leaves the host require cache unchanged', () => {
    const cacheBefore = Object.keys(require.cache)
    const first = loadIsolatedRoute<Fixture>(fixturePath, fixtureModules)
    first.state.value = 10
    const second = loadIsolatedRoute<Fixture>(fixturePath, fixtureModules)
    assert.equal(second.state.value, 0)
    assert.deepEqual(Object.keys(require.cache), cacheBefore)
  })

  it('rejects non-TypeScript targets and invalid timeouts', () => {
    assert.throws(() => loadIsolatedRoute('package.json', {}), /TypeScript source/)
    assert.throws(() => loadIsolatedRoute(fixturePath, fixtureModules, { timeoutMs: 0 }), /timeout/)
  })
})

describe('recording checkout fakes', () => {
  const plan = {
    table: 'mailing_lists',
    operations: [
      { method: 'select', args: ['id'] },
      { method: 'eq', args: ['created_by', 'user-1'] },
      { method: 'maybeSingle', args: [] },
    ],
    result: { data: { id: 'list-1' }, error: null },
  }

  it('records an exact query and returns only the configured result', async () => {
    const fake = createRecordingSupabase([plan])
    const result = await fake.client.from('mailing_lists').select('id').eq('created_by', 'user-1').maybeSingle()
    assert.deepEqual(result, plan.result)
    assert.deepEqual(fake.calls[0].operations, plan.operations)
    fake.assertComplete()
  })

  it('supports a count query awaited without a single-row terminal', async () => {
    const fake = createRecordingSupabase([{
      table: 'mailing_list_records',
      operations: [
        { method: 'select', args: ['id', { count: 'exact', head: true }] },
        { method: 'eq', args: ['mailing_list_id', 'list-1'] },
      ],
      result: { data: null, error: null, count: 1201 },
    }])
    const result = await fake.client.from('mailing_list_records')
      .select('id', { count: 'exact', head: true }).eq('mailing_list_id', 'list-1')
    assert.equal(result.count, 1201)
    fake.assertComplete()
  })

  it('rejects unconfigured tables and preserves violations after a caught error', () => {
    const fake = createRecordingSupabase([])
    assert.throws(() => fake.client.from('orders'), /Unconfigured query/)
    assert.throws(() => fake.assertComplete(), /Unexpected database calls/)
  })

  it('rejects a missing ownership filter or an unexpected write', async () => {
    const missing = createRecordingSupabase([plan])
    const query = missing.client.from('mailing_lists').select('id')
    await assert.rejects(Promise.resolve(query), /Incomplete query/)
    assert.throws(() => missing.assertComplete(), /Unexpected database calls/)
    const write = createRecordingSupabase([plan])
    assert.throws(() => write.client.from('mailing_lists').insert({ id: 'list-2' }), /Unconfigured insert/)
  })

  it('requires each configured query to run and forbids repeated execution', async () => {
    const unused = createRecordingSupabase([plan])
    assert.throws(() => unused.assertComplete(), /not started/)
    const fake = createRecordingSupabase([{
      table: 'orders', operations: [{ method: 'select', args: ['id'] }], result: { data: [], error: null },
    }])
    const query = fake.client.from('orders').select('id')
    assert.throws(() => fake.assertComplete(), /not awaited/)
    await query
    await assert.rejects(Promise.resolve(query), /already executed/)
  })

  it('returns a detached result so a test cannot change future fixtures', async () => {
    const fake = createRecordingSupabase([plan])
    const result = await fake.client.from('mailing_lists').select('id').eq('created_by', 'user-1').maybeSingle()
    assert.notEqual(result.data, plan.result.data)
    fake.assertComplete()
  })

  it('passes only the fixed authenticated user and preserves response status', async () => {
    const handler = fakeAuth('user-1').withAuth(async (request, auth) => {
      assert.equal(auth.userId, 'user-1')
      assert.equal(request.headers.get('content-type'), 'application/json')
      return fakeNextServer.NextResponse.json(await request.json(), { status: 201 })
    })
    const response = await handler(jsonRequest({ total: 5 }, { 'content-type': 'application/json' }))
    assert.equal(response.status, 201)
    assert.equal(response.ok, true)
    assert.deepEqual(await response.json(), { total: 5 })
  })

  it('returns 401 without calling a protected handler when the fake user is absent', async () => {
    const handler = fakeAuth(null).withAuth(async () => { throw new Error('Must not run') })
    const response = await handler(jsonRequest({}))
    assert.equal(response.status, 401)
    assert.equal(response.ok, false)
  })
})
