// Isolated process. Use the installed query builder, fictional identities and an in-memory transport.
import { strict as assert } from 'node:assert'
import { randomUUID, webcrypto } from 'node:crypto'
import { NextRequest } from 'next/server'
import { register } from 'tsconfig-paths'
import { createClient } from '@supabase/supabase-js'

const owner = randomUUID()
const other = randomUUID()
const path = '/api/contact-cards'
const url = 'http://localhost' + path
const input = {
  id: randomUUID(), name: 'Fictional office', first_name: 'River', last_name: 'Example',
  company: '', street_address: '100 Example Way', suite_unit_apt: 'Unit 10', city: 'Boston',
  state: 'MA', zip_code: '02108', email: 'river@example.invalid', phone: '202-555-0101', is_default: false,
}
const instant = new Date(0).toISOString()
const saved = { ...input, user_id: owner, is_soft_deleted: false, created_at: instant, updated_at: instant }
const original = { ...saved, id: randomUUID(), name: 'Default', is_default: true }
const foreign = { ...original, id: randomUUID(), user_id: other, name: 'Other office' }
const deleted = { ...saved, id: randomUUID(), is_soft_deleted: true }
const rows = [{ ...original }, foreign, deleted]
const writes: string[] = []
const problems: string[] = []
let fault: 'lost' | 'failed' | 'read' | 'foreign' | undefined
let cookieOwner: string | null = other

function replace(name: string, exports: object) {
  const id = require.resolve(name)
  require.cache[id] = { id, filename: id, loaded: true, exports } as NodeModule
}

function database(accessToken?: () => Promise<string>) {
  const fetchRows: typeof fetch = async (target, init) => {
    const { pathname, searchParams } = new URL(String(target))
    const account = accessToken ? owner : cookieOwner
    if (accessToken && new Headers(init?.headers).get('authorization') !== 'Bearer fictional') problems.push('wrong token')
    if (!account || pathname !== '/rest/v1/contact_cards') problems.push('wrong table or missing identity')
    const error = (code: string) => Response.json({ code, message: 'private database failure' }, { status: 400 })
    const method = init?.method ?? 'GET'
    if (method === 'GET') {
      if (searchParams.get('user_id') !== 'eq.' + account ||
          searchParams.get('is_soft_deleted') !== 'eq.false') problems.push('missing owner or active filter')
      if (fault === 'read') return error('offline')
      const id = searchParams.get('id')
      const matches = rows.filter(row => !row.is_soft_deleted && row.user_id === account && (!id || id === 'eq.' + row.id))
      return Response.json(fault === 'foreign' ? [foreign] : matches)
    }
    writes.push(method)
    if (method !== 'POST' || fault === 'failed') return error('offline')
    const body = JSON.parse(String(init?.body))
    if (body.user_id !== account) problems.push('wrong owner')
    if (rows.some(row => row.id === body.id ||
        (!row.is_soft_deleted && row.user_id === account && row.name === body.name))) return error('23505')
    const row = { ...saved, ...body }
    rows.push(row)
    if (fault === 'lost') throw Error('Fictional save response lost')
    return Response.json(row, { status: 201 })
  }
  return createClient('http://127.0.0.1:1', 'fictional-anon', {
    global: { fetch: fetchRows }, auth: { persistSession: false, autoRefreshToken: false }, accessToken,
  })
}

async function run() {
  register({ baseUrl: process.cwd(), paths: { 'server-only': ['node_modules/next/dist/compiled/server-only/empty.js'] } })
  globalThis.fetch = async () => { problems.push('network'); throw Error('Network disabled') }
  const user = (id: string | null) => ({ data: { user: id ? { id } : null } })
  const cookie = () => {
    const db = database()
    return { auth: { getUser: async () => user(cookieOwner) }, from: db.from.bind(db) }
  }
  replace('@/utils/supabase/server', { createClient: cookie, createServerClient: cookie })
  replace('@/utils/supabase/service', { createServiceClient: () => ({
    auth: { getUser: async (token: string) => user(token === 'fictional' ? owner : null) },
  }) })
  replace('@supabase/supabase-js', {
    createClient: (_url: unknown, _anon: unknown, options: { accessToken: () => Promise<string> }) => database(options.accessToken),
  })
  const cards = await import('@/app/api/contact-cards/route')
  const send = (payload?: object | string, auth = 'Bearer fictional') => {
    const request = new NextRequest(url, {
      method: payload === undefined ? 'GET' : 'POST', headers: auth ? { Authorization: auth } : {},
      body: typeof payload === 'string' ? payload : JSON.stringify(payload),
    })
    return payload === undefined ? cards.GET(request) : cards.POST(request)
  }
  if (process.argv[2] === 'form') {
    await exerciseForm(send)
    assert.deepEqual(problems, [])
    console.log('Sender card checks passed form')
    return
  }
  async function check(status: number, body?: object | string, auth?: string) {
    const response = await send(body, auth)
    assert.equal(response.status, status)
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
    const result = await response.json()
    if (status >= 400) assert.doesNotMatch(JSON.stringify(result), /private database|Fictional|Example|target|23505/i)
    return result
  }

  const refused = await send({ ...input, is_default: true })
  assert.deepEqual(writes, [], 'An interrupted create must never clear another default')
  assert.equal(refused.status, 409)
  assert.deepEqual(await check(200), [original])
  assert.deepEqual(await check(200, undefined, ''), [foreign])
  for (const auth of ['Bearer stale', 'invalid']) {
    await check(401, undefined, auth)
    await check(401, input, auth)
  }
  cookieOwner = null
  await check(401, undefined, '')
  await check(401, input, '')
  await check(409, { ...input, id: undefined, is_default: true })
  for (const invalid of ['{', { ...input, id: undefined }, { ...input, id: 'not-an-id' },
    { ...input, user_id: other }, { ...input, first_name: '   ' }, { ...input, state: '00' },
    { ...input, zip_code: 'abcde' }, { ...input, is_soft_deleted: true }, { ...input, team_id: other }]) {
    await check(400, invalid)
  }
  fault = 'read'
  await check(503)
  await check(503, input)
  fault = 'foreign'
  await check(503)
  fault = undefined
  assert.deepEqual(writes, [])

  assert.deepEqual(await check(201, input), saved)
  // Simulate a lost browser response. The exact request may recover the saved receipt.
  assert.deepEqual(await check(200, input), saved)
  for (const change of [{ phone: '202-555-0118' }, { email: 'changed@example.invalid' },
    { street_address: 'Changed' }, { company: 'Other' }, { name: 'Other' }, { suite_unit_apt: '' }]) {
    await check(409, { ...input, ...change })
  }
  assert.deepEqual(writes, ['POST'])
  for (const id of [randomUUID(), foreign.id, deleted.id]) await check(409, { ...input, id })
  assert.deepEqual(rows, [original, foreign, deleted, saved])

  const next = { ...input, name: 'Another office', id: randomUUID() }
  fault = 'failed'
  await check(503, next)
  assert.equal(rows.length, 4)
  fault = 'lost'
  assert.deepEqual(await check(200, next), { ...saved, ...next })
  fault = undefined
  const concurrent = { ...input, id: randomUUID(), name: 'Both tabs' }
  const replies = await Promise.all([send(concurrent), send(concurrent)])
  assert.deepEqual(replies.map(response => response.status).sort(), [200, 201])
  for (const reply of replies) assert.deepEqual(await reply.json(), { ...saved, ...concurrent })
  assert.equal(rows.filter(row => row.id === concurrent.id).length, 1)
  assert.deepEqual(rows[0], original)
  assert.ok(writes.every(method => method === 'POST'))
  assert.deepEqual(problems, [])
  console.log('Sender card checks passed route')
}

// Render the actual dialog and private request wrapper. Only the account and transport are simulated.
async function exerciseForm(send: (payload?: object | string, auth?: string) => Promise<Response>) {
  const { JSDOM } = await import('jsdom')
  const dom = new JSDOM('<!doctype html><body></body>', { url, pretendToBeVisual: true })
  for (const key of ['window', 'document', 'Node', 'NodeFilter', 'HTMLElement', 'HTMLInputElement', 'HTMLButtonElement',
    'HTMLFormElement', 'MutationObserver', 'Event', 'CustomEvent', 'getComputedStyle', 'requestAnimationFrame',
    'cancelAnimationFrame'] as const) {
    Object.defineProperty(globalThis, key, { configurable: true, value: dom.window[key] })
  }
  Object.defineProperty(globalThis, 'ResizeObserver', { value: class { observe() {} unobserve() {} disconnect() {} } })
  if (!globalThis.crypto) Object.defineProperty(globalThis, 'crypto', { value: webcrypto })
  const { createElement } = await import('react')
  const { render, act, fireEvent } = await import('@testing-library/react/pure')
  const controller = new AbortController()
  const account = {
    owner, signal: controller.signal, token: async () => 'fictional', end: () => controller.abort(),
  }
  replace('@/components/auth/private-account', { usePrivateAccount: () => account })
  replace('@/components/ui/use-toast', { useToast: () => ({ toast() {} }) })
  const { ContactCardForm } = await import('@/components/orders/contact-card-form')
  let mode: 'lost' | 'ambiguous' | 'normal' | 'late' = 'lost'
  const posted: Array<typeof input> = []
  let reads = 0
  let finish!: () => void
  let pending: AbortSignal | null | undefined
  globalThis.fetch = async (target, options) => {
    const auth = new Headers(options?.headers).get('authorization')
    if (target !== path || auth !== 'Bearer fictional' || options?.cache !== 'no-store' || !options.signal) {
      problems.push('unbound contact request')
      return new Response(null, { status: 401 })
    }
    if (options.method !== 'POST') {
      reads++
      return mode === 'ambiguous' ? new Response(null, { status: 503 }) : send(undefined, auth)
    }
    const payload = JSON.parse(String(options.body))
    posted.push(payload)
    const result = await send(payload, auth)
    if (mode === 'lost') throw Error('Fictional confirmation lost')
    if (mode === 'ambiguous') return Response.json({ ...await result.json(), user_id: other })
    if (mode === 'late') {
      pending = options.signal
      await new Promise<void>(resolve => { finish = resolve })
    }
    return result
  }
  const mount = (name: string) => {
    const events: string[] = []
    const ui = render(createElement(ContactCardForm, {
      open: true, onSuccess: () => events.push('saved'), onOpenChange: open => { if (!open) events.push('closed') },
    }))
    for (const [field, value] of Object.entries({ ...input, name })) {
      if (field !== 'id' && field !== 'is_default') {
        fireEvent.change(document.getElementById(field)!, { target: { value } })
      }
    }
    const form = document.querySelector('form')!
    const save = async (twice = false) => act(async () => {
      fireEvent.submit(form)
      if (twice) fireEvent.submit(form)
    })
    return { ui, save, events }
  }
  const first = mount('  Test senders  ')
  await first.save(true)
  assert.deepEqual(problems, [])
  assert.equal(posted.length, 1)
  assert.equal(reads, 1)
  assert.deepEqual(first.events.sort(), ['closed', 'saved'])
  assert.equal(rows.filter(row => row.name === 'Test senders').length, 1)
  first.ui.unmount()

  mode = 'ambiguous'
  const second = mount('Second')
  await second.save()
  assert.deepEqual(second.events, [])
  assert.ok(second.ui.getByRole('alert'))
  mode = 'normal'
  await second.save()
  assert.equal(posted.length, 3)
  assert.notEqual(posted[1].id, posted[0].id)
  assert.deepEqual(posted[1], posted[2])
  assert.equal(rows.filter(row => row.name === 'Second').length, 1)
  assert.deepEqual(second.events.sort(), ['closed', 'saved'])
  second.ui.unmount()

  const collision = mount('Second')
  await collision.save()
  assert.ok(collision.ui.getByRole('alert'))
  assert.deepEqual(collision.events, [])
  fireEvent.change(document.getElementById('name')!, { target: { value: 'Third' } })
  await collision.save()
  assert.notEqual(posted[3].id, posted[4].id)
  assert.deepEqual(collision.events.sort(), ['closed', 'saved'])
  collision.ui.unmount()

  mode = 'late'
  const last = mount('Late')
  await last.save()
  assert.ok(pending)
  const before = reads
  await act(async () => { controller.abort(); finish() })
  assert.ok(pending.aborted)
  assert.deepEqual(last.events, [])
  assert.equal(reads, before)
  last.ui.unmount()
  dom.window.close()
}

void run().catch(error => { console.error(error); process.exit(1) })
