import { strict as assert } from 'node:assert'
import { JSDOM } from 'jsdom'
import { transferClient } from '@/lib/assets/artwork-client'
import { artworkLifetime } from '@/lib/assets/artwork-reference'
import { alice, bob } from '../tags/examples'
import { selected, stub, TransferTest } from './transfer-examples'

type Session = { user: { id: string }; access_token: string }
const login = (id: string): Session => ({ user: { id }, access_token: 'demo-' + id })

async function run() {
  const db = new TransferTest()
  await db.start()
  const { local, operations } = db
  const dom = new JSDOM('<!doctype html><body></body>', {
    url: 'http://127.0.0.1:3010/dashboard/media', pretendToBeVisual: true,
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
  const { PrivateAccount } = await import('@/components/auth/private-account')
  const { default: Library } = await import('@/components/media/media-page-content')
  const urls = new Map<string, Blob>()
  const downloads: { file: string, blob?: Blob }[] = []
  let count = 0
  URL.createObjectURL = blob => {
    assert.ok(blob instanceof Blob)
    const url = 'blob:demo-' + ++count
    urls.set(url, blob)
    return url
  }
  URL.revokeObjectURL = url => { assert.ok(urls.delete(url)) }
  win.HTMLAnchorElement.prototype.click = function () {
    assert.equal(this.rel, 'noreferrer')
    downloads.push({ file: this.download, blob: urls.get(this.href) })
  }
  const errors: string[] = []
  const originalError = console.error
  console.error = (...args) => { errors.push(String(args[0]).slice(0, 150)) }
  const screen = render(h('div'))
  const body = () => document.body.textContent ?? ''
  const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement
  const click = (name: string) => act(async () => { button(name).click() })
  const choose = (file: File) => act(async () => {
    fireEvent.change(screen.getByLabelText('Private image'), { target: { files: [file] } })
  })
  let key = 0
  const mount = () => act(async () => {
    const transfers = transferClient(db, local.clock.now)
    screen.rerender(h(PrivateAccount, {
      children: h(Library, { transfers }), closedTitle: 'Library closed', key: ++key,
    }))
  })
  const changeUser = (id: string | null) => act(async () => {
    local.viewer = id
    session = id ? login(id) : null
    for (const fn of listeners) fn(id ? 'SIGNED_IN' : 'SIGNED_OUT', session)
  })
  const visible = (show: boolean) => act(async () => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: !show })
    document.dispatchEvent(new win.Event('visibilitychange'))
  })
  const wait = async (condition: () => boolean) => {
    const limit = Date.now() + 8000
    while (!condition() && Date.now() < limit) {
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)) })
    }
    assert.ok(condition(), 'Timed out waiting for ' + String(condition) + ' in ' + body().slice(-300))
  }
  const closed = () => {
    assert.equal(urls.size, 0)
    assert.equal(document.querySelector('img, a[download], [src^="blob:"]'), null)
  }
  const file = selected()
  const details = () => click('Details for ' + file.name)
  const preview = async () => {
    await click('Preview image')
    await wait(() => !!document.querySelector('img'))
    const img = screen.getByAltText('Preview of ' + file.name)
    assert.equal(img.getAttribute('srcset'), null)
    assert.equal(img.getAttribute('draggable'), 'false')
    assert.deepEqual(await urls.get(img.getAttribute('src')!)?.arrayBuffer(), await file.arrayBuffer())
    assert.equal(urls.size, 1)
  }
  try {
    await mount()
    assert.match(body(), /No personal files found/)
    assert.ok(button('Upload image').disabled)
    await choose(new File(['fictional'], 'demo.svg', { type: 'image/svg+xml' }))
    await click('Upload image')
    assert.match(body(), /Choose a PNG or JPEG/)
    assert.equal(operations.length, 0)
    await choose(file)
    await act(async () => { window.dispatchEvent(new win.Event('focus')) })
    assert.ok(!button('Upload image').disabled)
    db.after = async (step, response) => {
      if (step === 'upload') throw Error('Lost reply')
      return response
    }
    await click('Upload image')
    await wait(() => body().includes('choose the same file again'))
    assert.ok(button('Upload image').disabled)
    assert.equal(db.storage.values.size, 1)
    local.assertSingle()
    await changeUser(null)
    assert.match(body(), /Library closed/)
    await changeUser(bob)
    await mount()
    assert.ok(!body().includes(file.name))
    assert.equal(operations.length, 1)
    await changeUser(alice)
    await mount()
    assert.ok(button('Upload image').disabled)
    assert.equal(operations.length, 1)
    db.after = undefined
    await choose(selected())
    await act(async () => {
      const upload = button('Upload image')
      upload.click()
      upload.click()
    })
    await wait(() => body().includes('Original upload recovered'))
    assert.equal(operations.length, 2)
    assert.equal(operations[0], operations[1])
    local.assertSingle()
    assert.equal(db.storage.values.size, 0)
    closed()
    await details()
    closed()
    await preview()
    await click('Close preview')
    closed()
    await preview()
    const reads = db.requests.length
    await click('Download original')
    await wait(() => downloads.length > 0 && urls.size === 0)
    assert.deepEqual(db.requests.slice(reads), ['permit', 'read'])
    assert.equal(downloads[0].file, file.name)
    assert.deepEqual(await downloads[0].blob?.arrayBuffer(), await file.arrayBuffer())
    closed()
    await preview()
    await visible(false)
    closed()
    await visible(true)
    closed()
    await preview()
    await click('Cancel')
    closed()

    // Hiding a tab discards an unsubmitted selection. An interrupted
    // verification keeps its ticket but no stale dialog or automatic retry.
    await choose(selected(undefined, 'Another.png'))
    await visible(false)
    await visible(true)
    assert.ok(button('Upload image').disabled)
    const another = selected(undefined, 'Another.png')
    let complete!: () => void
    db.after = async (step, response) => {
      if (step === 'read') await new Promise<void>(resolve => { complete = resolve })
      return response
    }
    await choose(another)
    await click('Upload image')
    await wait(() => !!complete)
    const beforeHide = operations.length
    await visible(false)
    await visible(true)
    assert.ok(button('Upload image').disabled)
    assert.equal(db.storage.values.size, 1)
    assert.equal(operations.length, beforeHide)
    db.after = undefined
    await choose(another)
    await click('Upload image')
    await wait(() => body().includes('Original upload recovered'))
    assert.equal(operations.at(-1), operations.at(-2))
    assert.equal(db.storage.values.size, 0)
    await act(async () => { complete() })
    assert.equal(local.store.creations, 2)
    assert.equal(local.store.acceptances, 2)
    closed()
    await details()
    await preview()
    await act(async () => { window.dispatchEvent(new win.PageTransitionEvent('pagehide', { persisted: true })) })
    closed()
    assert.ok(!body().includes(file.name))
    await mount()
    // Let only a fraction of a second remain when the bytes arrive.
    db.after = (step, response) => {
      if (step === 'read') local.now += artworkLifetime - 120
      return response
    }
    await details()
    await preview()
    await wait(() => body().includes('This preview expired'))
    closed()
    db.after = undefined
    await preview()
    await changeUser(bob)
    closed()
    assert.ok(!body().includes(file.name))
    await mount()
    assert.match(body(), /No personal files found/)
    await changeUser(alice)
    await mount()
    await details()
    let release: (() => void) | undefined
    db.after = async (step, response) => {
      if (step === 'read') await new Promise<void>(resolve => { release = resolve })
      return response
    }
    await click('Download original')
    await wait(() => !!release)
    await changeUser(null)
    await changeUser(bob)
    await act(async () => { release!() })
    closed()
    assert.equal(downloads.length, 1)
    await mount()
    for (const type of ['pagehide', 'pageshow']) {
      await act(async () => { window.dispatchEvent(new win.PageTransitionEvent(type, { persisted: true })) })
      closed()
      assert.ok(!body().includes(file.name))
    }
    assert.deepEqual(redirects, [])
    db.verify()
  } finally {
    cleanup()
    console.error = originalError
    dom.window.close()
  }
  assert.deepEqual(errors, [])
  assert.equal(listeners.size, 0)
  console.log('Checked the fictional transfer screen')
}
run().catch(error => {
  console.error(String(error).slice(0, 400), String(error?.stack).split('\n').filter(row => row.includes('fixture.ts')).slice(0, 4))
  process.exitCode = 1
})
