import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { JSDOM } from 'jsdom'
import { fields, type CountedTag, type PersonalTag } from '@/lib/tags/contract'

const alice = randomUUID(), bob = randomUUID()
const sample = (i: number, owner = alice): CountedTag => ({
  id: randomUUID(), user_id: owner, visibility: 'private', is_system: false, sort_order: i,
  name: (owner === alice ? 'Sample ' : 'Other ') + i, description: (owner === alice ? 'Description ' : 'Fictional second account ') + i,
  category: i % 2 ? 'custom' : 'campaign', created_at: new Date(Date.UTC(2025, 0, i)).toISOString(),
  color: '#123abc', count: i % 2 ? null : i === 2 ? 0 : i,
  countStatus: i % 2 ? 'unavailable' : 'known',
})
function stub(name: string, exports: unknown) {
  const file = require.resolve(name)
  require.cache[file] = { id: file, filename: file, loaded: true, exports } as NodeModule
}
type Session = { user: { id: string }; access_token: string }
const login = (id: string): Session => ({ user: { id }, access_token: 'demo-' + id })

async function run() {
  const dom = new JSDOM('<!doctype html><body></body>', {
    url: 'http://127.0.0.1:3010/dashboard/tags', pretendToBeVisual: true,
  })
  const win = dom.window
  for (const key of ['document', 'window', 'Element', 'DocumentFragment', 'NodeFilter', 'HTMLSelectElement',
    'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'Event', 'Node', 'MutationObserver',
    'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'CustomEvent', 'MouseEvent'] as const) {
    Object.defineProperty(globalThis, key, { configurable: true, value: win[key] })
  }
  let session: Session | null = login(alice)
  const listeners = new Set<(event: string, session: Session | null) => void>()
  const auth = {
    getUser: async () => ({ data: { user: session?.user ?? null } }),
    getSession: async () => ({ data: { session } }),
    onAuthStateChange(fn: (event: string, s: Session | null) => void) {
      listeners.add(fn)
      return { data: { subscription: { unsubscribe() { listeners.delete(fn) } } } }
    },
  }
  const redirects: string[] = []
  const router = { replace(url: string) { redirects.push(url) } }
  stub('@/utils/supabase/client', { createClient: () => ({ auth }) })
  stub('next/navigation', { useRouter: () => router })
  const { createElement: h } = await import('react')
  const { act, render, fireEvent, cleanup } = await import('@testing-library/react/pure')
  const { default: Page } = await import('@/app/dashboard/tags/page')
  const original = Array.from({ length: 13 }, (_, i) => sample(i + 1))
  let tags = original.slice(), mode = '', reads = 0, unexpected = 0
  const changes: { path: string; input: Record<string, unknown> }[] = []
  let finish: (() => void) | undefined
  global.fetch = async (input, options) => {
    const headers = new Headers(options?.headers)
    const viewer = headers.get('x-yls-viewer')
    if (!viewer || !session || session.user.id !== viewer ||
        headers.get('Authorization') !== 'Bearer ' + session.access_token ||
        options?.mode !== 'same-origin' || options.cache !== 'no-store' ||
        options.redirect !== 'error' || !options.signal || options.signal.aborted) {
      unexpected++
      throw Error('Unexpected tag request')
    }
    const matched = { 'X-YLS-Viewer': 'matched' }
    if (input === '/api/tags/enhanced-stats' && !options.method) {
      reads++
      const rows = structuredClone(tags)
      if (mode === 'late') await new Promise<void>(resolve => { finish = resolve })
      if (mode === 'denied') return Response.json({}, { status: 401 })
      if (mode === 'failed') throw Error('Simulated interruption')
      if (mode === 'wrong') return Response.json({ tags: [sample(4, bob)] }, { headers: matched })
      if (mode === 'unsupported') return Response.json({ tags: [{ ...sample(1), is_system: true }] }, { headers: matched })
      return Response.json({ tags: rows }, { headers: mode === 'unmatched' ? {} : matched })
    }
    const create = options.method === 'POST' && input === '/api/tags'
    const existing = tags.find(tag => input === '/api/tags/' + tag.id)
    if (create || (existing && options.method === 'PATCH')) {
      const data = JSON.parse(String(options.body))
      changes.push({ path: String(input), input: data })
      const tag: PersonalTag = {
        id: existing?.id ?? randomUUID(), user_id: viewer, visibility: 'private', is_system: false,
        created_at: existing?.created_at ?? '2025-01-01T00:00:00Z',
        name: existing?.name ?? data.name, category: data.category, color: data.color,
        description: data.description, sort_order: data.sort_order,
      }
      if (mode === 'saving') await new Promise<void>(resolve => { finish = resolve })
      if (mode === 'conflict') return Response.json({}, { status: 409 })
      if (mode === 'lost') throw Error('Lost save response')
      if (mode === 'receipt') tag.user_id = bob
      if (mode === 'value') tag.description = 'Different'
      if (!['receipt', 'value', 'unchanged', 'saving'].includes(mode)) {
        tags = tags.filter(value => value.id !== tag.id)
        tags.push({ ...tag, count: 0, countStatus: 'known' })
      }
      if (mode === 'committed') throw Error('Lost reply after saving')
      return Response.json({ tag }, { status: create ? 201 : 200, headers: matched })
    }
    unexpected++
    throw Error('Unplanned action')
  }
  const screen = render(h('div'))
  const body = () => document.body.textContent ?? ''
  const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement
  const click = (name: string) => act(async () => { button(name).click() })
  const set = (name: string, value: string) => act(async () => {
    fireEvent.change(screen.getByLabelText(name), { target: { value } })
  })
  let key = 0
  const mount = () => act(async () => { screen.rerender(h(Page, { key: ++key })) })
  const changeUser = (id: string | null) => act(async () => {
    session = id ? login(id) : null
    for (const fn of listeners) fn(id ? 'SIGNED_IN' : 'SIGNED_OUT', session)
  })
  const visible = (show: boolean) => act(async () => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: !show })
    document.dispatchEvent(new win.Event('visibilitychange'))
  })
  const hidden = () => {
    assert.doesNotMatch(body(), /Sample |Description |Synthetic new tag|Synthetic change/)
    assert.equal(screen.queryByRole('dialog'), null)
    assert.equal(document.querySelector('textarea'), null)
  }
  try {
    for (const width of [375, 1280]) {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: width })
      await mount()
      assert.match(body(), /Showing 1 to 12 of 13/)
      assert.match(body(), /Media count unavailable/)
      assert.doesNotMatch(body(), /Delete|Merge|Analytics|Export|Import|unused/i)
      await click('Next')
      assert.match(body(), /Showing 13 to 13 of 13/)
      assert.ok(button('Next').disabled)
      await click('List')
      assert.equal(button('List').getAttribute('aria-pressed'), 'true')
      assert.ok(button('Edit Sample 13'))
      await set('Category', 'campaign')
      assert.match(body(), /Showing 1 to 6 of 6/)
      await set('Media files', 'without')
      assert.ok(button('Edit Sample 2'))
      assert.equal(screen.getAllByRole('listitem').length, 1)
      await set('Media files', 'unknown')
      assert.match(body(), /No matching tags/)
      await click('Clear filters')
      await set('Sort by', 'files')
      assert.match(screen.getAllByRole('listitem')[0].textContent ?? '', /Sample 12/)
      await set('Sort by', 'newest')
      assert.match(screen.getAllByRole('listitem')[0].textContent ?? '', /Sample 13/)
      await set('Search tags', 'description 9')
      assert.equal(screen.getAllByRole('listitem').length, 1)
      await click('Edit Sample 9')
      assert.ok((screen.getByLabelText('Name') as HTMLInputElement).readOnly)
      await set('Description', 'Synthetic change')
      await visible(false)
      hidden()
      await visible(true)
      assert.equal((screen.getByLabelText('Description') as HTMLTextAreaElement).value, 'Synthetic change')
      await click('Cancel')
      assert.match(body(), /Showing 1 to 12 of 13/)
      await click('Grid')
    }
    assert.equal(changes.length, 0)
    const focus = () => act(async () => { window.dispatchEvent(new win.Event('focus')) })
    tags = [sample(2)]
    await mount()
    assert.match(body(), /0 personal media files/)
    tags = [{ ...tags[0], count: 1 }]
    await focus()
    assert.match(body(), /1 personal media file/)
    await click('Edit Sample 2')
    await set('Description', 'Stashed draft')
    await visible(false)
    tags = [{ ...tags[0], description: 'Newer change' }]
    await visible(true)
    assert.equal(screen.queryByRole('dialog'), null)
    assert.doesNotMatch(body(), /Stashed draft/)
    assert.match(body(), /Newer change/)
    assert.match(body(), /changed elsewhere/)
    tags = []
    await mount()
    assert.match(body(), /No personal tags yet/)
    tags = [sample(7), { ...sample(8), name: 'sample 7' }].map(tag => ({
      ...tag, count: null, countStatus: 'ambiguous' as const,
    }))
    await mount()
    assert.ok(button('Edit Sample 7').disabled)
    assert.match(body(), /count unknown/)
    tags = original.slice()
    for (mode of ['wrong', 'failed', 'unsupported', 'unmatched']) {
      await mount()
      hidden()
      assert.match(body(), /unavailable/)
    }
    mode = ''
    await click('Reload tags')
    await click('Create tag')
    await set('Name', ' sample 1 ')
    await click('Save tag')
    assert.match(body(), /already have a tag/)
    assert.equal(changes.length, 0)
    await set('Name', 'Synthetic new tag')
    await act(async () => { const target = button('Save tag'); target.click(); target.click() })
    assert.equal(changes.length, 1)
    assert.equal(changes[0].path, '/api/tags')
    assert.equal(changes[0].input.visibility, 'private')
    assert.match(body(), /Tag saved/)
    assert.equal(screen.queryByRole('dialog'), null)
    await set('Search tags', 'Synthetic new tag')
    assert.ok(button('Edit Synthetic new tag'))
    await set('Search tags', 'Sample 2')
    await click('Edit Sample 2')
    await set('Description', 'Synthetic change')
    await click('Save tag')
    assert.equal(changes.length, 2)
    assert.equal(changes[1].path, '/api/tags/' + original[1].id)
    assert.deepEqual(changes[1].input.expected, fields(original[1]))
    assert.match(body(), /Synthetic change/)
    tags = original.slice()
    for (const fault of ['lost', 'receipt', 'value', 'conflict', 'unchanged']) {
      mode = ''
      await mount()
      await click('Edit Sample 2')
      await set('Description', 'Synthetic change')
      const before: number = changes.length
      mode = fault
      await click('Save tag')
      assert.match(body(), /could not confirm the save/, fault)
      assert.doesNotMatch(body(), /Tag saved/)
      hidden()
      mode = ''
      await click('Reload tags')
      assert.match(body(), /last save was not confirmed/)
      assert.equal(changes.length, before + 1)
    }
    tags = [{ ...sample(4), category: null, color: null }]
    await mount()
    await click('Edit Sample 4')
    await set('Description', 'Only the description changed')
    await click('Save tag')
    assert.match(body(), /Tag saved/)
    assert.equal(changes.at(-1)?.input.color, null)
    assert.equal(changes.at(-1)?.input.category, null)
    const committedBefore: number = changes.length
    await click('Create tag')
    await set('Name', 'Later recovered')
    mode = 'committed'
    await click('Save tag')
    assert.match(body(), /could not confirm/)
    mode = ''
    await click('Reload tags')
    assert.ok(button('Edit Later recovered'))
    assert.equal(tags.filter(tag => tag.name === 'Later recovered').length, 1)
    assert.equal(changes.length, committedBefore + 1)
    mode = 'late'
    await mount()
    assert.match(body(), /Checking your tags/)
    assert.ok(finish)
    await visible(false)
    mode = ''
    tags = [sample(14)]
    await visible(true)
    await act(async () => { finish?.() })
    assert.ok(button('Edit Sample 14'))
    assert.equal(screen.queryByRole('button', { name: 'Edit Sample 2' }), null)
    await click('Edit Sample 14')
    await set('Description', 'Synthetic change')
    mode = 'saving'
    finish = undefined
    await click('Save tag')
    assert.ok(finish)
    const pending: number = changes.length
    await changeUser(null)
    hidden()
    await changeUser(bob)
    await act(async () => { finish?.() })
    hidden()
    mode = ''
    tags = [sample(1, bob)]
    await mount()
    assert.ok(button('Edit Other 1'))
    hidden()
    await changeUser(alice)
    assert.doesNotMatch(body(), /Other 1/)
    tags = original.slice()
    await mount()
    await click('Edit Sample 1')
    for (const event of ['pagehide', 'pageshow']) {
      await act(async () => { window.dispatchEvent(new win.PageTransitionEvent(event, { persisted: true })) })
      hidden()
    }
    mode = 'denied'
    await mount()
    hidden()
    assert.match(body(), /Tag Manager closed/)
    assert.equal(changes.length, pending)
    assert.equal(unexpected, 0)
    assert.ok(reads > 10)
    assert.equal(redirects.length, 0)
  } finally {
    cleanup()
    dom.window.close()
  }
  assert.equal(listeners.size, 0)
  console.log('Verified tag dashboard locally')
}
run().catch(error => {
  console.error(String(error).slice(0, 260), String(error?.stack).split('\n').filter(row => row.includes('fixture.ts')).slice(0, 4))
  process.exitCode = 1
})
