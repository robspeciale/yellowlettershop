// Keep auth and the in-memory PostgREST transport inside this process.
import { strict as assert } from 'node:assert'
import { NextRequest } from 'next/server'
import { register } from 'tsconfig-paths'
import { createClient } from '@supabase/supabase-js'

const created_at = '2026-12-15T12:00:00Z'
const lists = [
  { id: 'empty', name: 'Empty', created_by: 'owner', is_active: true, record_count: 0 },
  { id: 'saved', name: 'Saved', created_by: 'owner', is_active: true, record_count: 3 },
  { id: 'partial', name: 'Incomplete', created_by: 'owner', is_active: false, record_count: 1 },
  { id: 'private', name: 'Other', created_by: 'other', is_active: true, record_count: 1 },
].map(list => ({ ...list, created_at }))
const rows = [
  { id: 'a', mailing_list_id: 'saved', status: 'active' },
  { id: 'c', mailing_list_id: 'saved', status: 'doNotContact' },
  { id: 'b', mailing_list_id: 'saved', status: 'active' },
  { id: 'd', mailing_list_id: 'partial', status: 'active' },
  { id: 'e', mailing_list_id: 'private', status: 'active' },
].map(record => ({ ...record, created_at }))
const requests: URL[] = []
let change: 'archive' | 'transfer' | 'failure' | undefined

const fetchRows: typeof fetch = async (input, init) => {
  const url = new URL(String(input))
  requests.push(url)
  const params = url.searchParams
  const matches = (row: Record<string, unknown>, prefix = '') =>
    Object.entries(row).every(([key, value]) => {
      const filter = params.get(prefix + key)
      return !filter || filter === 'eq.' + String(value)
    })
  function page<T extends { id: string }>(data: T[]) {
    // All fixtures share one timestamp. Only the explicit second sort resolves ties.
    if (params.get('order') === 'created_at.desc,id.desc') {
      data.sort((a, b) => b.id.localeCompare(a.id))
    }
    const offset = Number(params.get('offset'))
    const limit = Number(params.get('limit') ?? '100')
    const exact = new Headers(init?.headers).get('prefer')?.includes('count=exact')
    return Response.json(data.slice(offset, offset + limit), {
      headers: { 'Content-Range': '*/' + (exact ? data.length : '*') },
    })
  }
  if (url.pathname.endsWith('/mailing_lists')) return page(lists.filter(list => matches(list)))
  if (!url.pathname.endsWith('/mailing_list_records') || change === 'failure') {
    return Response.json({ message: 'private database detail' }, { status: 500 })
  }
  const joined = params.get('select')?.includes('mailing_lists!inner(')
  return page(rows.filter(row => {
    if (!matches(row)) return false
    if (!joined) return true
    const parent = lists.find(list => list.id === row.mailing_list_id)!
    // A competing update can invalidate the earlier owner check before this read.
    return matches({
      ...parent,
      is_active: change === 'archive' ? false : parent.is_active,
      created_by: change === 'transfer' ? 'other' : parent.created_by,
    }, 'mailing_lists.')
  }))
}

function stub(name: string, exports: unknown) {
  const id = require.resolve(name)
  require.cache[id] = { id, filename: id, loaded: true, exports } as NodeModule
}

async function run() {
  register({ baseUrl: process.cwd(), paths: {
    '@/*': ['./*'], 'server-only': ['node_modules/next/dist/compiled/server-only/empty.js'],
  } })
  const auth = { getUser: (id?: string) => ({ data: { user: id ? { id } : null } }) }
  stub('@/utils/supabase/server', { createClient: () => ({ auth }) })
  stub('@/utils/supabase/service', {
    createServiceClient: () => ({ auth }),
    createClient: () => createClient('http://127.0.0.1:1', 'fixture', {
      global: { fetch: fetchRows }, auth: { persistSession: false, autoRefreshToken: false },
    }),
  })
  const { GET } = await import('@/app/api/designer/recipients/route')
  async function get(query: string, expected = 200, user = 'owner') {
    const response = await GET(new NextRequest('http://localhost/api/designer/recipients?' + query, {
      headers: user ? { authorization: 'Bearer ' + user } : {},
    }), undefined)
    assert.equal(response.status, expected)
    if (expected === 200) assert.equal(response.headers.get('Cache-Control'), 'private, no-store')
    return response.json()
  }
  const saved = 'kind=records&listId=saved'
  await get(saved, 401, '')
  assert.equal(requests.length, 0)
  for (const id of ['partial', 'private', 'missing']) {
    assert.deepEqual(await get('kind=records&listId=' + id, 404), { error: 'List not found' })
  }
  await get(saved, 404, 'other')
  assert.ok(requests.every(url => url.pathname.endsWith('/mailing_lists')))
  assert.deepEqual(await get('kind=lists'), { lists: [
    { id: 'saved', name: 'Saved', recordCount: 3 },
    { id: 'empty', name: 'Empty', recordCount: 0 },
  ] })
  assert.deepEqual(await get('kind=records&listId=empty'), { records: [], count: 0 })
  const first = await get(saved + '&limit=2')
  const second = await get(saved + '&limit=2&offset=2')
  assert.equal(first.count, 3)
  assert.equal(second.count, 3)
  assert.deepEqual([...first.records, ...second.records].map(row => row.id), ['c', 'b', 'a'])
  for (change of ['archive', 'transfer'] as const) {
    assert.deepEqual(await get(saved), { records: [], count: 0 })
  }
  change = 'failure'
  assert.deepEqual(await get(saved, 500), { error: 'Failed to load recipients' })
  console.log('Verified designer recipient visibility and paging')
}

run().catch(error => { console.error(error); process.exitCode = 1 })
