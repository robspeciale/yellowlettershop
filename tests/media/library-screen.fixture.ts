import { strict as assert } from 'node:assert'
import { JSDOM } from 'jsdom'
import { alice, bob, personal, serial } from '../tags/examples'
import { DemoLibrary, file } from './library-examples'

function stub(name: string, exports: unknown) {
  const file = require.resolve(name)
  require.cache[file] = { id: file, filename: file, loaded: true, exports } as NodeModule
}
type Session = { user: { id: string }; access_token: string }
const login = (id: string): Session => ({ user: { id }, access_token: 'demo-' + id })

async function run() {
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
  const { default: Page } = await import('@/app/dashboard/media/page')
  const db = new DemoLibrary()
  global.fetch = db.fetch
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
    db.owner = id
    session = id ? login(id) : null
    for (const fn of listeners) fn(id ? 'SIGNED_IN' : 'SIGNED_OUT', session)
  })
  const visible = (show: boolean) => act(async () => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: !show })
    document.dispatchEvent(new win.Event('visibilitychange'))
  })
  const toggle = (name: string) => act(async () => { fireEvent.click(screen.getByLabelText(name)) })
  const hidden = () => {
    assert.doesNotMatch(body(), /Design \d|Label 1|Blue, green|Renamed file|Winter, proof/)
    assert.equal(screen.queryByRole('dialog'), null)
    assert.equal(document.querySelector('#file-name, #new-tag'), null)
  }
  try {
    for (const width of [375, 1280]) {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: width })
      db.files = Array.from({ length: 25 }, (_, i) => file(i + 1, alice, {
        tags: i === 0 ? ['Label 1', 'Blue, green'] : i === 1 ? ['Blue, green'] : [],
      }))
      await mount()
      assert.match(body(), /25 files/)
      assert.equal(screen.getAllByRole('checkbox').length, 25)
      await toggle('Select Design 1.pdf')
      await click('Next')
      assert.match(body(), /Page 2 of 2/)
      assert.ok(button('Next').disabled)
      await toggle('Select Design 25.pdf')
      await click('Manage selected tags')
      assert.ok(button('Add Blue, green to 1 file'))
      assert.ok(button('Remove Blue, green from 1 file'))
      assert.match(body(), /1 of 2 files/)
      await click('Close')
      await click('List view')
      assert.equal(button('List view').getAttribute('aria-pressed'), 'true')
      await set('Filter by tag', 'blue, green')
      assert.match(body(), /Select all 2 matches/)
      assert.doesNotMatch(body(), /selected across all pages/)
      await set('Filter by tag', 'label 1')
      assert.match(body(), /Match all/)
      assert.equal(screen.queryByText('Design 2.pdf'), null)
      await set('Search files', 'missing')
      assert.match(body(), /No files match/)
      await click('Clear filters')
      await set('Files per page', '12')
      assert.match(body(), /Page 1 of 3/)
      assert.equal(document.querySelector('input[type=file], img, a[download]'), null)
      await click('Details for Design 1.pdf')
      await set('File name', 'New.png')
      assert.ok(button('Save name').disabled)
      await click('Cancel')
    }
    await click('Next')
    await click('Next')
    await toggle('Select Design 25.pdf')
    await click('Previous')
    await click('Previous')
    await click('Details for Design 1.pdf')
    await set('File name', 'New name.pdf')
    db.files[24] = file(25, alice, { filename: 'Changed elsewhere.pdf', updated_at: '2026-12-18T12:00:00Z' })
    await click('Save name')
    assert.doesNotMatch(body(), /selected across all pages/)
    assert.match(body(), /selection cleared/i)
    assert.equal(db.edits.length, 1)
    db.edits = []
    db.files = [file(1), file(2, alice, { tags: ['OTHER, TAG'] })]
    await mount()
    await click('Manage tags for Design 1.pdf')
    await set('New tag name', 'Other, tag')
    assert.ok(button('Create and apply').disabled)
    await set('New tag name', 'New note')
    await visible(false)
    hidden()
    await visible(true)
    assert.equal((screen.getByLabelText('New tag name') as HTMLInputElement).value, 'New note')
    await click('Close')
    await click('Details for Design 1.pdf')
    await set('File name', 'Keep this name.pdf')
    await visible(false)
    hidden()
    await visible(true)
    assert.equal((screen.getByLabelText('File name') as HTMLInputElement).value, 'Keep this name.pdf')
    await visible(false)
    db.files = [file(2)]
    await visible(true)
    assert.equal(screen.queryByRole('dialog'), null)
    assert.doesNotMatch(body(), /Design 1.pdf|Keep this name.pdf/)
    db.mode = 'later'
    await click('Manage tags for Design 2.pdf')
    await click('Add Label 1 to 1 file')
    assert.match(body(), /could not verify the current files/i)
    assert.doesNotMatch(body(), /Confirmed 1|file updated/i)
    db.mode = ''
    assert.equal(db.edits.length, 1)
    db.edits = []
    assert.equal(db.created.length, 0)
    db.files = [file(1), file(2), file(3)]
    await mount()
    await toggle('Select all 3 matches')
    await click('Manage selected tags')
    await set('New tag name', ' LABEL 1 ')
    assert.ok(button('Create and apply').disabled)
    db.mode = 'lost-second'
    await click('Add Blue, green to 3 files')
    assert.match(body(), /Confirmed 1, unchanged 0, unconfirmed 1, not attempted 1/)
    hidden()
    db.mode = ''
    await click('Check saved files')
    assert.deepEqual(db.edits, [serial(1), serial(2)])
    assert.equal(screen.getAllByText('Blue, green', { selector: 'li' }).length, 2)
    await toggle('Select all 3 matches')
    await click('Manage selected tags')
    await click('Add Blue, green to 1 file')
    assert.deepEqual(db.edits, [serial(1), serial(2), serial(3)])
    assert.match(body(), /1 file updated. 2 files already matched/)
    await click('Manage selected tags')
    await set('New tag name', 'Winter, proof')
    await click('Create and apply')
    assert.equal(db.created.length, 1)
    assert.match(body(), /The tag was created. 3 files updated/)
    assert.equal(screen.getAllByText('Winter, proof', { selector: 'li' }).length, 3)
    await click('Manage tags for Design 2.pdf')
    await click('Remove Blue, green from 1 file')
    assert.deepEqual(db.files[1].tags, ['Winter, proof'])
    await click('Details for Design 2.pdf')
    await set('File name', 'Renamed file.pdf')
    await click('Save name')
    await click('Reload files')
    assert.ok(button('Details for Renamed file.pdf'))
    assert.equal(db.edits.length, 8)
    db.mode = 'during-save'
    await toggle('Select all 3 matches')
    await click('Manage selected tags')
    await click('Add Label 1 to 3 files')
    assert.ok(db.finish)
    await visible(false)
    hidden()
    await visible(true)
    await act(async () => { db.finish?.() })
    assert.match(body(), /save was interrupted/)
    hidden()
    db.mode = ''
    await click('Check saved files')
    assert.equal(db.edits.length, 9)
    assert.equal(db.files.filter(row => row.tags?.includes('Label 1')).length, 1)
    db.finish = undefined
    db.mode = 'no-tags'
    await mount()
    assert.ok(button('Manage tags for Design 1.pdf').disabled)
    assert.ok(!button('Details for Design 1.pdf').disabled)
    assert.match(body(), /Could not verify your personal tags/)
    for (const mode of ['partial', 'no-files', 'unmatched']) {
      db.mode = mode
      await mount()
      hidden()
      assert.match(body(), /Could not verify your file list/)
    }
    db.mode = ''
    db.files = []
    await mount()
    assert.match(body(), /No personal files/)
    db.files = [file(1), file(2)]
    await mount()
    await click('Manage tags for Design 1.pdf')
    db.mode = 'during-save'
    await click('Add Label 1 to 1 file')
    assert.match(body(), /Checking tag changes/)
    assert.ok(button('Add Label 1 to 1 file').disabled)
    assert.ok(db.finish)
    const edits = db.edits.length
    await changeUser(null)
    hidden()
    await changeUser(bob)
    await act(async () => { db.finish?.() })
    hidden()
    db.mode = ''
    db.files = [file(1, bob, { filename: 'Second account.pdf' })]
    db.tags = [personal(1, bob)]
    await mount()
    hidden()
    assert.ok(button('Details for Second account.pdf'))
    await click('Details for Second account.pdf')
    await changeUser(alice)
    assert.doesNotMatch(body(), /Second account/)
    hidden()
    db.files = [file(1)]
    db.tags = [personal(1)]
    await mount()
    await click('Details for Design 1.pdf')
    for (const type of ['pagehide', 'pageshow']) {
      await act(async () => { window.dispatchEvent(new win.PageTransitionEvent(type, { persisted: true })) })
      hidden()
    }
    await mount()
    await click('Manage tags for Design 1.pdf')
    await visible(false)
    session = login(bob)
    db.owner = bob
    await visible(true)
    hidden()
    await changeUser(alice)
    db.mode = 'late'
    db.finish = undefined
    await mount()
    assert.ok(db.finish)
    session = login(bob)
    db.owner = bob
    await act(async () => { db.finish?.() })
    hidden()
    await changeUser(alice)
    db.mode = 'denied'
    await mount()
    assert.match(body(), /Media library closed/)
    hidden()
    assert.deepEqual(db.failures, [])
    assert.equal(db.edits.length, edits)
    assert.equal(redirects.length, 0)
  } finally {
    cleanup()
    dom.window.close()
  }
  assert.equal(listeners.size, 0)
  console.log('Verified library screen locally')
}
run().catch(error => {
  console.error(String(error).slice(0, 300), String(error?.stack).split('\n').filter(row => row.includes('fixture.ts')).slice(0, 4))
  process.exitCode = 1
})
