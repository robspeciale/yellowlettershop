import { strict as assert } from 'node:assert'
import { JSDOM } from 'jsdom'
import { createElement as el } from 'react'
import * as service from './private-lists-service'

const { login, pause, reads, respond, writes, samples } = service

async function run() {
  const dom = new JSDOM('<body></body>', { url: 'http://127.0.0.1:3010/', pretendToBeVisual: true })
  const win = dom.window
  for (const key of ['window','self','document','HTMLElement','Element','HTMLInputElement','MutationObserver',
    'Node','Event','CustomEvent','NodeFilter','DocumentFragment','getComputedStyle','requestAnimationFrame',
    'cancelAnimationFrame','localStorage','sessionStorage','HTMLButtonElement'] as const) {
    Object.defineProperty(globalThis, key, { configurable: true, value: win[key] })
  }
  // The DOM simulator has no drawing surface. Exercise column sizing with
  // a fixed character width here and check actual fonts in the browser.
  Object.defineProperty(win.HTMLCanvasElement.prototype, 'getContext', { value: (kind: string) =>
    kind === '2d' ? { font: '', measureText: (text: string) => ({ width: text.length * 7 }) } : null,
  })
  Object.defineProperty(win, 'matchMedia', { value: () => ({
    matches: false, addEventListener() {}, removeEventListener() {},
  }) })
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://lists.invalid'
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'fictional-list-page'
  globalThis.fetch = service.service
  for (const moduleName of ['@/utils/supabase/client', 'next/navigation']) {
    const id = require.resolve(moduleName)
    require.cache[id] = { id, filename: id, loaded: true, exports: service } as NodeModule
  }
  Object.defineProperty(win, 'innerWidth', { configurable: true, value: 375 })
  const { render, fireEvent, act, cleanup } = await import('@testing-library/react/pure')
  const { PrivateListSession } = await import('@/components/mailing-list-manager/private-list-session')
  const { default: Manager } = await import('@/app/mailing-services/mailing-list-manager/components/MailingListManagerContent')
  const mount = () => render(el(PrivateListSession, { children: el(Manager) }))
  const drain = async () => { await act(async () => { await new Promise(ok => setTimeout(ok, 5)) }) }
  const contents = () => document.body.textContent ?? ''
  const absent = (pattern: RegExp) => assert.doesNotMatch(contents(), pattern)
  const has = (pattern: RegExp) => assert.match(contents(), pattern)
  const button = (name: string | RegExp) => Array.from(document.querySelectorAll('button')).find(b => {
    const label = (b.getAttribute('aria-label') || b.textContent || '').trim()
    return typeof name === 'string' ? label === name : name.test(label)
  })
  const click = async (name: string | RegExp) => {
    const target = button(name)
    assert.ok(target && !target.disabled, 'Missing control ' + name)
    fireEvent.click(target)
    await drain()
  }
  const names = () => Array.from(document.querySelectorAll('tbody button[aria-label^="View records in "]'),
    b => b.textContent)
  const original = samples.A.lists[0]
  const nextId = (n: number) => '00000000-0000-4000-8000-a' + String(n).padStart(11, '0')
  const first = { tag: { id: nextId(80), name: 'Oak' } }
  const second = { tag: { id: nextId(81), name: 'Willow' } }
  const now = new Date()
  const rows = Array.from({ length: 23 }, (_, n) => ({
    ...original, id: nextId(n + 1), name: 'Group ' + String(n + 1).padStart(2, '0'),
    record_count: n, tags: n === 0 ? [first] : n === 1 ? [second] : n === 2 ? [first, second] : [],
    created_at: n === 22 ? '' : new Date(now.getFullYear(), now.getMonth() - (n < 2 ? 1 : 0), 1).toISOString(),
  }))
  samples.A.lists = rows
  login('A')
  const view = mount()
  const input = (label: string) => view.getByLabelText(label, { selector: 'input' }) as HTMLInputElement
  const select = (label: string) => view.getByLabelText(label, { selector: 'select' }) as HTMLSelectElement
  const change = (target: HTMLElement, value: string) => fireEvent.change(target, { target: { value } })
  const check = (label: string) => fireEvent.click(input(label))
  const update = async (table: string) => {
    act(() => service.refresh(table))
    await drain()
  }
  try {
    await drain()
    has(/23 lists available/)
    assert.equal(names().length, 20)
    await click('Next')
    assert.deepEqual(names(), ['Group 21', 'Group 22', 'Group 23'])
    const search = input('Search lists by name')
    search.focus()
    change(search, 'Group 02')
    assert.equal(win.document.activeElement === search, true)
    assert.deepEqual(names(), ['Group 02'])
    change(search, '')
    change(select('Sort lists'), 'recordCount-desc')
    assert.equal(names()[0], 'Group 23')
    await click('Sort by Records, ascending')
    assert.equal(select('Sort lists').value, 'recordCount-asc')
    assert.equal(names()[0], 'Group 01')
    change(select('Date created'), 'last-month')
    assert.deepEqual(names(), ['Group 01', 'Group 02'])
    has(/creation date is unavailable/)
    await click('Clear filters')
    await click('Tags')
    check('Tag Oak')
    assert.deepEqual(names(), ['Group 01', 'Group 03'])
    await click('Advanced Search')
    assert.ok(input('Tag Oak').checked)
    check('Tag Willow')
    assert.deepEqual(names(), ['Group 01', 'Group 02', 'Group 03'])
    change(select('Tag match'), 'all')
    assert.deepEqual(names(), ['Group 03'])
    await click('Close advanced search')
    await click('Tags (2, all)')
    assert.ok(input('Tag Oak').checked && input('Tag Willow').checked)
    assert.equal(select('Match personal tags').value, 'all')
    check('Tag Oak')
    assert.deepEqual(names(), ['Group 02', 'Group 03'])
    await click('Clear filters')
    console.log('Passed paging, dates, focus, sorting and shared selections')

    Object.defineProperty(win, 'innerWidth', { configurable: true, value: 1280 })
    await click('Advanced Search')
    has(/Mailing history filters are paused/)
    absent(/Apply Filters|First Name|Last Name|Address Line/)
    check('List Group 02')
    assert.deepEqual(names(), ['Group 02'])
    await click('Add name filter')
    assert.deepEqual(names(), [])
    has(/Complete or remove/)
    change(input('List name 1'), 'Group 03')
    assert.deepEqual(names(), [])
    change(select('Match conditions'), 'OR')
    assert.deepEqual(names(), ['Group 02', 'Group 03'])
    await click('Close advanced search')
    await click(/^Advanced Search/)
    await click('Add name filter')
    change(input('List name 2'), 'Group 01')
    assert.equal(input('List name 1').value, 'Group 03')
    assert.deepEqual(names(), ['Group 01', 'Group 02', 'Group 03'])
    await click('Remove name filter 1')
    assert.equal(input('List name 1').value, 'Group 01')
    assert.deepEqual(names(), ['Group 01', 'Group 02'])
    await click('Clear advanced filters')
    change(select('List size and limits'), 'range')
    change(input('Minimum records'), '0')
    assert.deepEqual(names(), [])
    change(input('Maximum records'), '1')
    assert.deepEqual(names(), ['Group 01', 'Group 02'])
    change(input('Maximum records'), '1.2')
    assert.deepEqual(names(), [])
    change(select('List size and limits'), 'top')
    change(input('Number of lists'), '2')
    assert.deepEqual(names(), ['Group 22', 'Group 23'])
    change(select('List size and limits'), 'random')
    const sample = names()
    assert.equal(sample.length, 2)
    await update('mailing_lists')
    assert.deepEqual(names(), sample)
    await click('Clear advanced filters')
    console.log('Passed grouped rules, ranges and whole-list limits')

    check('Tag Willow')
    respond('partial-links')
    await update('mailing_list_tags')
    absent(/Willow|Oak/)
    has(/could not verify the personal tags/)
    assert.deepEqual(names(), [])
    respond('normal')
    await click('Check tags again')
    assert.deepEqual(names(), ['Group 02', 'Group 03'])
    assert.equal(input('Tag Willow').checked, true)
    rows[1].tags = []
    rows[2].tags = [first]
    await update('tags')
    assert.deepEqual(names(), [])
    has(/selected tag is unavailable/)
    await click('Clear tag selection')
    assert.equal(names().length, 20)
    respond('foreign-link')
    await update('mailing_list_tags')
    absent(/Willow|Oak/)
    has(/Personal tag filters are unavailable/)
    assert.equal(names().length, 20)
    respond('normal')
    await click('Check tags again')
    check('List Group 02')
    rows[1].is_active = false
    await update('mailing_lists')
    assert.deepEqual(names(), [])
    has(/selected list is unavailable/)
    await click('Clear list selection')
    await click('Close advanced search')
    await click('Next')
    assert.equal(names().length, 2)
    rows[20].is_active = rows[21].is_active = rows[22].is_active = false
    await update('mailing_lists')
    await drain()
    absent(/Next|Page 2/)
    assert.equal(names().length, 19)
    console.log('Passed missing and conflicting evidence and stale selections')

    assert.ok(reads.every(entry => /\/(mailing_lists|mailing_list_tags)$/.test(entry.url.pathname)))
    const gaps: string[] = []
    const recordGap = (failed: boolean, title: string) => { if (failed) gaps.push(title) }
    change(select('Date created'), 'today')
    await drain()
    rows[3].created_at = new Date().toISOString()
    await update('mailing_lists')
    recordGap(!names().includes('Group 04'), 'new list omitted today')
    await click('Clear filters')
    await click('Tags')
    check('Tag Oak')
    await click('Rename Group 01')
    change(input('New list name'), 'Unsaved suffix')
    rows[0].tags = []
    await update('mailing_list_tags')
    assert.deepEqual(names(), ['Group 03'])
    assert.equal(document.querySelector('[role=dialog]'), null)
    await click('Clear filters')
    const reopened = !!document.querySelector('[role=dialog]')
    recordGap(reopened, 'hidden rename reopened')
    if (reopened) await click('Cancel')
    await click('No campaigns shown')
    has(/Campaign Usage: Group 01/)
    rows[0].is_active = false
    await update('mailing_lists')
    recordGap(/Group 01/.test(contents()), 'withdrawn list visible in campaign dialog')
    rows[0].is_active = true
    cleanup()
    login('A')
    mount()
    await drain()
    await click('Version history for Group 01')
    rows[0].is_active = false
    await update('mailing_lists')
    recordGap(!!document.querySelector('[role=dialog]'), 'history of withdrawn list remained')
    rows[0].is_active = true
    await update('mailing_lists')
    recordGap(!!document.querySelector('[role=dialog]'), 'previous history reopened')
    cleanup()

    for (const resource of ['mailing_list_tags', 'mailing_list_records'] as const) {
      login('A')
      const finishRead = pause(resource)
      mount()
      await drain()
      if (resource === 'mailing_list_records') await click('Group 01')
      assert.ok(reads.at(-1)!.url.pathname.endsWith('/' + resource))
      login('B', false)
      finishRead()
      await drain()
      recordGap(/Group 0|Amber01|Oak/.test(contents()), 'changed account during ' + resource)
      cleanup()
    }
    console.log('Refresh checks', gaps.join(', ') || 'verified')
    assert.deepEqual(gaps, [])
    login('A')
    mount()
    await drain()
    const release = pause('mailing_list_tags')
    await update('mailing_list_tags')
    const previous = reads.at(-1)!
    assert.equal(previous.url.pathname, '/rest/v1/mailing_list_tags')
    act(() => login(null))
    absent(/Oak|Willow|Group \d/)
    assert.ok(previous.signal?.aborted)
    act(() => login('B'))
    release()
    await drain()
    absent(/Oak|Willow|Group \d/)
    const secondView = mount()
    await drain()
    assert.ok(secondView.container.textContent?.includes('Birch'))
    absent(/Oak|Willow|Group \d/)
    assert.equal(writes.length, 0)
    assert.deepEqual(service.unexpected, [])
    const extra = reads.filter(entry => !/\/(mailing_lists|mailing_list_tags)$/.test(entry.url.pathname))
    assert.deepEqual(extra.map(entry => entry.url.pathname), ['/rest/v1/mailing_list_versions', '/rest/v1/mailing_list_records'])
    assert.ok(extra.every(entry => entry.account === 'A' &&
      entry.url.searchParams.get('mailing_list_id') === 'eq.' + rows[0].id))
    console.log('Passed sign-out, changed viewer and delayed responses with zero writes')
  } finally {
    cleanup()
    win.close()
  }
}

void run().catch(error => {
  console.error(String(error).slice(0, 320), String(error?.stack).split('\n').filter(line => line.includes('fixture.ts')).slice(0, 3))
  process.exit(1)
})
