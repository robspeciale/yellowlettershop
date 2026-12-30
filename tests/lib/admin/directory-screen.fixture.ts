import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { JSDOM } from 'jsdom'
import { alice, bob, other, staff, stamp, stub } from './history-example'

type Session = { user: { id: string } }
type Pending = {
  resolve: (response: Response) => void
  viewer: string
  path: string
  signal: AbortSignal
  check: boolean
}
const profile = {
  user_id: alice, full_name: 'Fictional owner', first_name: 'Previous', last_name: 'Name',
  role: 'user', account_status: null, created_at: null,
}
const second = {
  user_id: bob, full_name: '   ', first_name: 'Jo-Anne', last_name: "O'Neil",
  role: 'admin', account_status: 'suspended', created_at: stamp,
}
const page = { users: [profile, second], page: 1, limit: 25, total: 2 }
const firstPath = '/api/admin/users?page=1&limit=25'
const headers = { 'X-YLS-Viewer': 'matched' }

async function run() {
  const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://127.0.0.1:3010/', pretendToBeVisual: true })
  for (const key of ['document', 'window', 'Element', 'HTMLElement', 'HTMLSelectElement', 'HTMLInputElement', 'Event',
    'Node', 'MutationObserver', 'getComputedStyle', 'MouseEvent'] as const) {
    Object.defineProperty(globalThis, key, { configurable: true, value: dom.window[key] })
  }
  let session: Session | null = { user: { id: staff } }
  const listeners = new Set<(event: string, value: Session | null) => void>()
  const auth = {
    onAuthStateChange(fn: (event: string, value: Session | null) => void) {
      listeners.add(fn)
      queueMicrotask(() => { if (listeners.has(fn)) fn('INITIAL_SESSION', session) })
      return { data: { subscription: { unsubscribe() { listeners.delete(fn) } } } }
    },
  }
  stub('@/utils/supabase/client', { createClient: () => ({ auth }) })
  const { createElement: h } = await import('react')
  stub('next/link', (props: Record<string, unknown>) => {
    const link = { ...props }
    assert.equal(link.prefetch, false)
    delete link.prefetch
    return h('a', link)
  })
  const pending: Pending[] = []
  let unexpected = 0
  global.fetch = async (input, init) => {
    const path = String(input)
    const head = new Headers(init?.headers)
    const viewer = head.get('X-YLS-Viewer')
    const signal = init?.signal
    if (viewer && signal && path.startsWith('/api/admin/users?') && init.cache === 'no-store' &&
        init.mode === 'same-origin' && init.redirect === 'error' && !init.method) {
      return new Promise<Response>(resolve => pending.push({
        path, viewer, signal, check: head.get('x-yls-access-only') === '1', resolve,
      }))
    }
    unexpected++
    throw Error('Unexpected request')
  }
  const { act, render, fireEvent, cleanup } = await import('@testing-library/react/pure')
  const { default: Directory } = await import('@/app/dashboard/admin/users/page')
  const show = render(h('div'))
  const body = () => document.body.textContent ?? ''
  const hidden = () => {
    assert.doesNotMatch(body(), /Fictional owner|O'Neil|Previous Name|matching profiles/)
    assert.equal(show.queryByRole('table'), null)
  }
  const cleared = () => {
    hidden()
    assert.equal((show.queryByRole('searchbox') as HTMLInputElement | null)?.value ?? '', '')
  }
  const change = async (id: string | null) => {
    session = id ? { user: { id } } : null
    await act(async () => { for (const fn of [...listeners]) fn(id ? 'SIGNED_IN' : 'SIGNED_OUT', session) })
  }
  const click = async (name: string) => act(async () => { show.getByRole('button', { name }).click() })
  const type = async (value: string) => act(async () => {
    fireEvent.change(show.getByRole('searchbox', { name: 'Search by name' }), { target: { value } })
  })
  const select = async (name: string, value: string) => act(async () => {
    fireEvent.change(show.getByRole('combobox', { name }), { target: { value } })
  })
  const nav = async (event: string) => act(async () => {
    window.dispatchEvent(new dom.window.PageTransitionEvent(event, { persisted: true }))
  })
  const visibility = async (hidden: boolean) => act(async () => {
    Object.defineProperty(document, 'hidden', { value: hidden, configurable: true })
    document.dispatchEvent(new window.Event('visibilitychange'))
  })
  function next(check = false) {
    const request = pending.shift()
    assert.ok(request, 'No pending request. Screen starts with ' + body().slice(0, 140))
    assert.equal(request.viewer, session?.user.id)
    assert.equal(request.check, check)
    return request
  }
  const reply = async (request: Pending, data: unknown, status = 200) => act(async () => {
    request.resolve(status === 204 ? new Response(null, { status, headers }) : Response.json(data, { status, headers }))
  })
  async function load(data: unknown = page, path = firstPath) {
    const read = next()
    assert.equal(read.path, path)
    await reply(read, data)
    hidden()
    const check = next(true)
    assert.equal(check.path, path)
    await reply(check, null, 204)
  }
  try {
    await act(async () => { show.rerender(h(Directory)) })
    assert.match(body(), /Loading profiles/)
    await load()
    assert.match(body(), /Showing 1–2 of 2 matching profiles/)
    assert.doesNotMatch(body(), /Invalid Date|Previous Name|Reset Password|Activate|Suspend\b/)
    const name = show.getByRole('link', { name: /Fictional owner/ })
    assert.equal(name.getAttribute('href'), '/dashboard/admin/users/' + alice)
    const first = name.closest('tr')!
    assert.doesNotMatch(first.textContent ?? '', /Active/)
    assert.equal(first.textContent?.match(/Unavailable/g)?.length, 2)
    const old = show.getByRole('link', { name: /Jo-Anne O'Neil/ })
    assert.equal(old.getAttribute('href'), '/dashboard/admin/users/' + bob)
    assert.ok(old.closest('tr')?.textContent?.includes(new Date(stamp).toLocaleDateString()))
    assert.ok(old.closest('tr')?.textContent?.includes('Suspended'))

    await type('*')
    assert.match(body(), /up to eight name parts/)
    assert.equal(pending.length, 0)
    await type("O'Neil")
    await click('Search')
    await load({ ...page, users: [second], total: 1 }, firstPath + '&search=O%27Neil')
    assert.doesNotMatch(body(), /Fictional owner/)
    await nav('pagehide')
    cleared()
    await nav('pageshow')
    const rows = Array.from({ length: 25 }, () => ({ ...profile, user_id: randomUUID() }))
    await load({ ...page, users: rows, total: 26 })
    assert.match(body(), /Showing 1–25 of 26/)
    await click('Next')
    hidden()
    const delayed = next()
    assert.match(delayed.path, /page=2/)
    await select('Role', 'admin')
    assert.ok(delayed.signal.aborted)
    await reply(delayed, { ...page, page: 2, total: 26, users: [profile] })
    hidden()
    await load({ ...page, total: 1, users: [second] }, firstPath + '&role=admin')
    await select('Status', 'active')
    const filtered = firstPath + '&role=admin&status=active'
    await load({ ...page, total: 1, users: [second] }, filtered)
    hidden()
    assert.match(body(), /Could not verify/)
    await click('Retry')
    await load({ ...page, total: 1, users: [{ ...second, account_status: 'active' }] }, filtered)
    assert.match(show.getByRole('table').textContent ?? '', /Active/)
    await click('Clear filters')
    await reply(next(), {}, 503)
    hidden()
    await click('Retry')
    await reply(next(), { ...page, total: 3 })
    hidden()
    await click('Retry')
    await load({ ...page, users: [], total: 0 })
    assert.match(body(), /No matching profiles/)
    await click('Search')
    await load({ ...page, users: rows, total: 26 })
    await click('Next')
    await load({ ...page, page: 2, total: 25, users: [] }, '/api/admin/users?page=2&limit=25')
    assert.match(body(), /page is no longer available/)
    await click('First page')
    await load()
    await type('Private surname')
    await visibility(true)
    cleared()
    await visibility(false)
    await load()
    await type('Fictional')
    await click('Search')
    const prior = next()
    await change(other)
    cleared()
    assert.ok(prior.signal.aborted)
    await reply(prior, { ...page, users: [profile], total: 1 })
    cleared()
    await load()
    await type("O'Neil")
    await change(null)
    cleared()
    assert.match(body(), /Sign in with a staff account/)
    await change(staff)
    await load()
    await type('Fictional')
    await click('Search')
    await reply(next(), { ...page, users: [profile], total: 1 })
    await reply(next(true), {}, 403)
    cleared()
    await click('Check access')
    cleared()
    await load()
    await type('Private surname')
    await act(async () => { window.dispatchEvent(new window.Event('yls:private-review-ended')) })
    cleared()
    await nav('pagehide')
    await nav('pageshow')
    cleared()
    assert.equal(pending.length, 0)
    assert.equal(unexpected, 0)
  } finally {
    cleanup()
    dom.window.close()
  }
  assert.equal(listeners.size, 0)
  console.log('Verified directory screen, interrupted filters, account changes and navigation without network')
}

run().catch(error => { console.error(error); process.exitCode = 1 })
