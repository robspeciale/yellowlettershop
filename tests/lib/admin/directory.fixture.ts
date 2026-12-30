import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { NextRequest } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { alice, bob, other, staff, stamp, stub } from './history-example'

const origin = 'http://127.0.0.1:3010'
const profile = {
  user_id: alice, full_name: "Éva O'Neil, Jr. (Test)", first_name: null, last_name: null,
  role: 'user', account_status: 'active', created_at: stamp,
}
const older = {
  user_id: bob, full_name: null, first_name: 'Jo-Anne', last_name: 'Smith',
  role: 'admin', account_status: null, created_at: null,
}
let viewer: string | null = null
let role = 'member'
let fault = ''
let unexpected = 0
const queries: URLSearchParams[] = []

async function transport(input: RequestInfo | URL, init?: RequestInit) {
  const request = new Request(input, init)
  const url = new URL(request.url)
  const query = url.searchParams
  if (request.method !== 'GET' || url.origin !== origin || url.pathname !== '/rest/v1/user_profiles') {
    unexpected++
    throw Error('Unexpected request')
  }
  if (viewer && query.get('user_id') === 'eq.' + viewer && query.get('select') === 'role,first_name,last_name') {
    return Response.json({ role, first_name: 'Fictional', last_name: 'Reviewer' })
  }
  queries.push(query)
  assert.equal(query.get('select'), 'user_id,full_name,first_name,last_name,role,account_status,created_at')
  assert.equal(request.headers.get('prefer'), 'count=exact')
  function rows(data: unknown[], count = data.length) {
    return Response.json(data, { headers: { 'Content-Range': '0-' + Math.max(0, data.length - 1) + '/' + count } })
  }
  switch (fault) {
    case 'missing': return Response.json([profile])
    case 'short': return rows([profile], 10)
    case 'duplicate': return rows([profile, profile])
    case 'incorrect-total': return rows([profile], 0)
    case 'extra': return rows([{ ...profile, settings: 'internal-fiction' }])
    case 'bad-date': return rows([{ ...profile, created_at: 'yesterday' }])
    case 'bad-status': return rows([{ ...profile, account_status: 'unknown' }])
    case 'bad-role': return rows([{ ...profile, role: 'owner' }])
    case 'changed': return rows([{ ...profile, account_status: 'suspended' }])
    case 'offline': return Response.json({ message: 'internal-fiction' }, { status: 400 })
    case 'empty': return rows([])
    case 'moved': return rows([], 25)
    case 'older': return rows([older])
    case 'all': return rows([profile, older])
    case 'last': return rows([profile], 1001)
    case 'first': return rows(Array.from({ length: 25 }, () => ({ ...profile, user_id: randomUUID() })), 26)
    default: return rows([profile])
  }
}

async function run() {
  global.fetch = async () => { unexpected++; throw Error('No network') }
  const client = createClient(origin, 'fictional-service', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, global: { fetch: transport },
  })
  stub('@/utils/supabase/service', { createServiceClient: () => client })
  stub('@/lib/auth/middleware', { getAuthenticatedUser: async () => viewer ? { id: viewer } : null })
  const { GET } = await import('@/app/api/admin/users/route')
  async function get(status: number, query = '', check = false, identity = viewer) {
    const response = await GET(new NextRequest(origin + '/api/admin/users?' + query, { headers: {
      ...(identity ? { 'X-YLS-Viewer': identity } : {}), ...(check ? { 'x-yls-access-only': '1' } : {}),
    } }))
    assert.equal(response.status, status, [role, query, fault, status, response.status].join(' '))
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
    if (response.ok && identity) assert.equal(response.headers.get('x-yls-viewer'), 'matched')
    const text = await response.text()
    assert.doesNotMatch(text, /internal-fiction|stripe_customer|settings|phone|street_address|email/i)
    if (status !== 200) assert.doesNotMatch(text, /Smith|Neil/)
    if (status === 204) assert.equal(text, '')
    return text ? JSON.parse(text) : null
  }

  await get(401)
  viewer = staff
  for (role of ['member', 'owner', 'user']) {
    await get(403)
    await get(403, '', true)
  }
  role = 'admin'
  await get(409, '', false, other)
  await get(204, '', true)
  for (const bad of [
    'search=', 'search=*', 'search=%25', 'search=_', 'search=%22all%22', 'search=' + 'A'.repeat(101),
    'role=owner', 'role=admin&role=admin', 'status=disabled', 'sortBy=last_sign_in_at', 'sortBy=email',
    'sortOrder=1', 'userId=' + alice, 'page=1.5', 'limit=1001', 'limit=-1', 'limit=3abc', 'page=0',
  ]) await get(400, bad)
  assert.equal(queries.length, 0)

  for (role of ['admin', 'super_admin']) {
    fault = 'all'
    assert.deepEqual(await get(200), { users: [profile, older], total: 2, page: 1, limit: 25 })
    const query = queries.at(-1)!
    assert.equal(query.get('order'), 'created_at.desc.nullslast,user_id.desc')
    assert.equal(query.get('offset'), '0')
    assert.equal(query.get('limit'), '25')
  }
  fault = 'first'
  assert.equal((await get(200)).users.length, 25)
  fault = 'last'
  assert.equal((await get(200, 'page=11&limit=100')).total, 1001)
  assert.equal(queries.at(-1)?.get('offset'), '1000')
  assert.equal(queries.at(-1)?.get('limit'), '100')
  fault = 'moved'
  assert.deepEqual((await get(200, 'page=2')).users, [])
  fault = 'empty'
  assert.deepEqual(await get(200), { users: [], total: 0, page: 1, limit: 25 })

  fault = ''
  const search = "Éva O'Neil, Jr. (Test)"
  await get(200, new URLSearchParams({ search, role: 'user', status: 'active', sortBy: 'full_name', sortOrder: 'asc' }).toString())
  const filtered = queries.at(-1)!
  assert.equal(filtered.get('role'), 'eq.user')
  assert.equal(filtered.get('account_status'), 'eq.active')
  assert.equal(filtered.get('order'), 'full_name.asc.nullslast,user_id.asc')
  assert.deepEqual(filtered.getAll('or'), search.split(' ').map(word =>
    `(full_name.ilike."%${word}%",first_name.ilike."%${word}%",last_name.ilike."%${word}%")`))
  await get(503, 'role=super_admin')
  await get(503, 'search=unrelated')
  fault = 'older'
  await get(200, 'search=Jo-Anne+smith')
  fault = 'changed'
  await get(503, 'status=active')
  assert.equal((await get(200, 'status=suspended')).users[0].account_status, 'suspended')
  for (fault of ['missing', 'short', 'duplicate', 'incorrect-total', 'extra', 'bad-date', 'bad-role', 'bad-status', 'offline']) {
    await get(503)
  }
  assert.equal(unexpected, 0)
  console.log('Verified directory reads, filters, counts and private access without network')
}

run().catch(error => { console.error(error); process.exitCode = 1 })
