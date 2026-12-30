// Run in isolation so these test clients never replace another suite's bindings.
import { strict as assert } from 'node:assert'
import { NextRequest, NextResponse } from 'next/server'

function stub(name: string, exports: unknown) {
  const id = require.resolve(name)
  require.cache[id] = { id, filename: id, loaded: true, exports } as NodeModule
}

function request(...credentials: string[]) {
  const headers = new Headers({ cookie: 'session=example' })
  for (const value of credentials) headers.append('Authorization', value)
  return new NextRequest('http://localhost/api/payments/methods', { headers })
}

async function run() {
  global.fetch = async () => { throw Error('No network in this fixture') }
  let cookies = 0
  let cookieError = false
  const tokens: string[] = []
  const roles: string[] = []
  const handled: string[] = []
  stub('@/utils/supabase/server', { createClient: async () => {
    cookies++
    return { auth: { getUser: () => ({
      data: { user: { id: 'browser-admin' } }, error: cookieError ? Error('Invalid cookie') : null,
    }) } }
  } })
  stub('@/utils/supabase/service', { createServiceClient: () => ({
    auth: { getUser(token: string) {
      tokens.push(token)
      if (token === 'unavailable') throw Error('Private provider details')
      if (token === 'stale') return { data: { user: null }, error: Error('Expired') }
      if (token === 'no-user') return { data: { user: null }, error: null }
      return { data: { user: { id: 'api-customer' } }, error: token === 'invalid' ? Error('Rejected') : null }
    } },
    from: () => ({ select: () => ({ eq: (_field: string, id: string) => ({ single: () => {
      roles.push(id)
      return { data: { role: id === 'browser-admin' ? 'admin' : 'user' } }
    } }) }) }),
  }) })
  const { withAuth } = await import('@/lib/auth/middleware')
  const { withAdmin } = await import('@/lib/admin/require-admin')
  const customer = withAuth(async (_req, { userId }) => {
    handled.push(userId)
    return NextResponse.json({ userId })
  })
  const staff = withAdmin(async (_req, { userId }) => {
    handled.push(userId)
    return NextResponse.json({ userId })
  })

  for (const value of ['Bearer stale', 'Bearer no-user', 'Bearer invalid']) {
    assert.equal((await customer(request(value), {})).status, 401)
    assert.equal((await staff(request(value))).status, 401)
  }
  assert.equal(cookies, 0)
  assert.deepEqual(roles, [])
  tokens.length = 0
  for (const values of [[''], ['Bearer'], ['Basic example'], ['Bearer a b'], ['Bearer a,b'],
    ['Bearer one', 'Bearer two'], ['Bearer a=b'], ['Bearer =']]) {
    assert.equal((await staff(request(...values))).status, 401)
  }
  assert.deepEqual(tokens, [])
  assert.deepEqual(handled, [])
  assert.equal(cookies, 0)

  for (const scheme of ['Bearer', 'bearer', 'bEaReR']) {
    const token = 'case-Sensitive_abc.123'
    const response = await customer(request(scheme + '  ' + token), {})
    assert.deepEqual(await response.json(), { userId: 'api-customer' })
    assert.equal(tokens.at(-1), token)
  }
  assert.equal((await staff(request('bearer customer'))).status, 403)
  assert.deepEqual(roles, ['api-customer'])
  assert.equal(cookies, 0)
  const errors: unknown[][] = []
  const log = console.error
  try {
    console.error = (...args) => { errors.push(args) }
    assert.equal((await customer(request('Bearer unavailable'), {})).status, 401)
  } finally {
    console.error = log
  }
  assert.ok(!errors.flat().map(String).join(' ').includes('Private provider details'))
  assert.equal(cookies, 0)
  assert.deepEqual(await (await customer(request(), {})).json(), { userId: 'browser-admin' })
  assert.equal((await staff(request())).status, 200)
  assert.deepEqual(roles, ['api-customer', 'browser-admin'])
  cookieError = true
  assert.equal((await staff(request())).status, 401)
  assert.equal(cookies, 3)
  assert.deepEqual(handled, ['api-customer', 'api-customer', 'api-customer', 'browser-admin', 'browser-admin'])
  console.log('Verified API credential selection')
}

run().catch(error => { console.error(error); process.exitCode = 1 })
