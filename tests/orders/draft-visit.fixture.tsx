// Exercise the real dynamic query, draft session, save queue and page with
// two fictional accounts. Only the leaf step controls and network are doubles.
import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { JSDOM } from 'jsdom'
import { createElement as h } from 'react'
import type { useOrderWorkflow } from '@/components/orders/OrderProvider'

function stub(name: string, exports: unknown) {
  const id = require.resolve(name)
  require.cache[id] = { id, filename: id, exports, loaded: true } as NodeModule
}

async function exercise() {
  const dom = new JSDOM('<!doctype html><body></body>', {
    url: 'http://localhost:3010/orders/new', pretendToBeVisual: true,
  })
  for (const k of ['window', 'document', 'Node', 'HTMLElement', 'Event', 'CustomEvent',
    'MutationObserver', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame'] as const) {
    Object.defineProperty(globalThis, k, { configurable: true, value: dom.window[k] })
  }
  const { render, act, fireEvent } = await import('@testing-library/react')
  const first = randomUUID(), second = randomUUID(), third = randomUUID(), submitted = randomUUID()
  const alice = { user: { id: randomUUID() }, access_token: 'first' }
  const bob = { user: { id: randomUUID() }, access_token: 'second' }
  let account = alice, visits = 0, paymentLoads = 0
  let changed!: (event: string, viewer: typeof alice) => void
  let workflow!: ReturnType<typeof useOrderWorkflow>
  const redirects: string[] = []
  const router = { replace: (path: string) => redirects.push(path), push: (path: string) => redirects.push(path) }
  stub('next/navigation', { useRouter: () => router, useSearchParams: () => new URLSearchParams(window.location.search) })
  stub('next/dynamic', () => () => { paymentLoads++; return null })
  stub('@/utils/supabase/client', { createClient: () => ({ auth: {
    getUser: async () => ({ data: { user: account.user } }),
    getSession: async () => ({ data: { session: account } }),
    onAuthStateChange(listener: typeof changed) {
      changed = listener
      visits++
      return { data: { subscription: { unsubscribe() {} } } }
    },
  } }) })
  stub('@/components/orders/OrderStepper', { OrderStepper: () => null })
  stub('@/components/orders/OrderNavigation', { OrderNavigation: () => null })
  for (const step of ['AddressValidationStep', 'DesignAndContentStep', 'CampaignSettingsStep', 'ReviewApprovalStep']) {
    stub('@/components/orders/steps/' + step, { [step]: () => null })
  }
  const { useOrderWorkflow: useFlow } = await import('@/components/orders/OrderProvider')
  function Step() {
    workflow = useFlow()
    const state = workflow.orderState
    return h('p', null, state.listData?.manualRecords?.[0]?.first_name ?? 'New entry')
  }
  stub('@/components/orders/steps/DataAndMappingStep', { DataAndMappingStep: Step })
  const Page = (await import('@/app/orders/new/page')).default
  const base = '/api/orders/drafts'
  const validation = { jobId: randomUUID(), status:'completed', reused:false, totalRecords:1,
    deliverableRecords:1, undeliverableRecords:0, validatedAt:new Date().toISOString(), validationMode:'skipped_dev' }
  let switchedDuringCheck = false
  const requests: { url: string; viewer: string; signal: AbortSignal; body: string; send: (response: Response) => void }[] = []
  const denied: string[] = []
  globalThis.fetch = async (path, options = {}) => {
    const url = String(path)
    if (url === '/api/contact-cards') return Response.json([])
    const headers = new Headers(options.headers)
    const viewer = account.access_token
    if (url === '/api/accuzip/results/' + validation.jobId && options.method === 'POST' &&
        headers.get('authorization') === 'Bearer first' && headers.get('X-YLS-Viewer') === alice.user.id &&
        JSON.parse(String(options.body)).view === 'summary') {
      const reply = Response.json(validation, { headers:{ 'X-YLS-Viewer':'matched' } })
      const read = reply.json.bind(reply)
      reply.json = async () => {
        const value = await read()
        account = bob
        switchedDuringCheck = true
        return value
      }
      return reply
    }
    if (headers.get('authorization') !== 'Bearer ' + viewer || options.redirect !== 'error' ||
        options.cache !== 'no-store' || options.mode !== 'same-origin' || !options.signal ||
        (url === base ? options.method !== 'POST' :
          (![first, second, third].some(id => url === base + '/' + id) || (options.method ?? 'GET') !== 'GET'))) {
      denied.push(url)
      throw Error('Unexpected transfer')
    }
    return new Promise<Response>(send => {
      requests.push({ url, viewer, signal: options.signal!, body: String(options.body ?? ''), send })
    })
  }
  const record = (name: string) => ({
    first_name: name, last_name: 'Fictional', address_line_1: '100 Paper Lane', city: 'Town', state: 'MA', zip_code: '01234',
  })
  const list = (name: string) => ({ useMailingData: true, manualRecords: [record(name)] })
  const saved = (name: string) => Response.json({
    orderState: { step: 1, isDraft: true, listData: list(name) }, updatedAt: new Date().toISOString(),
  })
  const path = (id: string) => '/orders/new?draftId=' + id
  const set = (url: string) => window.history.replaceState(null, '', url)
  set(path(first))
  const view = render(h(Page))
  const move = async (url: string) => {
    set(url)
    await act(async () => view.rerender(h(Page)))
  }
  const historyMove = async (direction: 'back' | 'forward') => {
    await act(async () => {
      await new Promise<void>(resolve => {
        window.addEventListener('popstate', () => resolve(), { once: true })
        window.history[direction]()
      })
      view.rerender(h(Page))
    })
  }
  const response = async (url: string, data: Response, at = 0) => {
    const req = requests.splice(at, 1)[0]
    assert.equal(req?.url, url)
    await act(async () => req.send(data))
    return req
  }
  const clear = () => assert.doesNotMatch(document.body.textContent ?? '', /Amber|Cobalt|Jade|New entry/)
  const displayed = (name: string) => assert.ok(view.getByText(name))
  const edit = async (name: string) => {
    await act(async () => workflow.updateOrderState({ listData: list(name) }))
  }
  const save = async () => {
    await act(async () => { void workflow.saveDraft() })
  }
  await act(async () => {})
  clear()
  await response(base + '/' + first, saved('Amber'))
  displayed('Amber')
  window.history.pushState(null, '', path(second))
  await act(async () => view.rerender(h(Page)))
  clear()
  await response(base + '/' + second, saved('Cobalt'))
  displayed('Cobalt')
  await historyMove('back')
  clear()
  assert.equal(window.location.search, '?draftId=' + first)
  await response(base + '/' + first, saved('Amber'))
  displayed('Amber')
  await historyMove('forward')
  clear()
  assert.equal(window.location.search, '?draftId=' + second)
  await response(base + '/' + second, saved('Cobalt'))
  displayed('Cobalt')
  await move('/orders/new?draft=' + first + '&source=list_builder')
  clear()
  await response(base + '/' + first, saved('Amber'))
  displayed('Amber')
  const same = visits
  await move(path(first) + '&source=other')
  assert.equal(visits, same)
  displayed('Amber')
  await edit('Cobalt')
  await move(path(third))
  clear()
  assert.equal(requests.length, 1, 'switch must flush pending edits before the debounce fires')
  const flush = await response(base, Response.json({ orderId: first, updatedAt: new Date(Date.now() + 1).toISOString() }))
  assert.equal(JSON.parse(flush.body).orderId, first)
  assert.equal(JSON.parse(flush.body).orderState.listData.manualRecords[0].first_name, 'Cobalt')
  await response(base + '/' + third, saved('Jade'))
  displayed('Jade')
  await move(path(second))
  const slow = requests[0]
  await move(path(third))
  assert.ok(slow.signal.aborted)
  clear()
  await response(base + '/' + third, saved('Jade'), 1)
  await response(base + '/' + second, Response.json({ submittedOrderId: submitted }))
  displayed('Jade')
  assert.deepEqual(redirects, [])

  for (const invalid of [
    Response.json({ error: 'Blocked' }, { status: 409 }),
    Response.json({ orderState: { step: 1, orderId: third, listData: list('Amber') }, updatedAt: new Date().toISOString() }),
    Response.json({ orderState: { step: 7, listData: list('Amber') }, updatedAt: new Date().toISOString() }),
  ]) {
    await move(path(first))
    clear()
    await response(base + '/' + first, invalid)
    assert.ok(view.getByRole('alert'))
    clear()
    await move(path(third))
    await response(base + '/' + third, saved('Jade'))
    displayed('Jade')
  }
  await move(path(second))
  await response(base + '/' + second, Response.json({ submittedOrderId: submitted }))
  assert.equal(redirects.pop(), '/orders/' + submitted)
  clear()

  for (const url of [path(''), path('unknown'), path(first) + '&draft=' + second, path(second) + '&draftId=' + second]) {
    await move(url)
    clear()
    assert.ok(view.getByRole('alert'))
    assert.equal(requests.length, 0)
  }
  await move('/orders/new?source=quick_order')
  displayed('New entry')
  const before = visits
  await edit('Amber')
  await save()
  await edit('Jade')
  await save()
  assert.equal(requests.length, 1)
  const update = new Date().toISOString()
  const creation = JSON.parse(requests[0].body).creationId
  assert.match(creation, /^[0-9a-f-]{36}$/)
  assert.ok(![first, second, third].includes(creation))
  const initial = await response(base, Response.json({ orderId: creation, updatedAt: update }))
  assert.equal(JSON.parse(initial.body).orderId, undefined)
  assert.equal(window.location.search, '?source=quick_order&draftId=' + creation)
  await move(window.location.href)
  displayed('Jade')
  assert.equal(visits, before)
  assert.equal(requests.length, 1)
  const follow = await response(base, Response.json({ orderId: creation, updatedAt: new Date(Date.now() + 1000).toISOString() }))
  const next = JSON.parse(follow.body)
  assert.equal(next.orderId, creation)
  assert.equal(next.expectedUpdate, update)
  assert.equal(next.orderState.listData.manualRecords[0].first_name, 'Jade')
  assert.equal(requests.length, 0)
  await move('/orders/new')
  displayed('New entry')
  await edit('Cobalt')
  await save()
  await move(path(third))
  clear()
  assert.equal(requests.length, 1)
  await response(base, Response.json({ orderId: JSON.parse(requests[0].body).creationId, updatedAt: update }))
  assert.equal(window.location.search, '?draftId=' + third)
  await response(base + '/' + third, saved('Jade'))
  displayed('Jade')

  await edit('Cobalt')
  await save()
  await response(base, Response.json({ error: 'Conflict' }, { status: 409 }))
  await move(path(first))
  clear()
  assert.match(view.getByRole('alert').textContent ?? '', /unsaved/i)
  await act(async () => { fireEvent.click(view.getByRole('button', { name: /return to current order/i })) })
  assert.equal(redirects.pop(), path(third))
  await move(path(third))
  displayed('Cobalt')
  assert.equal(requests.length, 0)

  account = bob
  await act(async () => changed('SIGNED_IN', bob))
  clear()
  assert.ok(view.getByText('This draft is closed'))
  view.unmount()
  account = alice
  set(path(second))
  const reopening = render(h(Page))
  await act(async () => {})
  assert.equal(requests.length, 1)
  account = bob
  await act(async () => changed('SIGNED_IN', bob))
  assert.ok(requests[0].signal.aborted)
  await response(base + '/' + second, saved('Cobalt'))
  clear()
  assert.ok(reopening.getByText('This draft is closed'))
  reopening.unmount()
  // Delay the login notification until after the draft or submitted
  // order response has been read. Neither result may reach the page.
  for (const reply of [saved('Cobalt'), Response.json({ submittedOrderId: submitted })]) {
    account = alice
    set(path(second))
    const switching = render(h(Page))
    await act(async () => {})
    const read = reply.json.bind(reply)
    reply.json = async () => { const data = await read(); account = bob; return data }
    await response(base + '/' + second, reply)
    assert.ok(switching.getByText('This draft is closed'))
    assert.deepEqual(redirects, [])
    clear()
    switching.unmount()
  }
  account = alice
  const verifying = render(h(Page))
  await act(async () => {})
  const fields = Object.keys(record('Cobalt'))
  await response(base + '/' + second, Response.json({
    updatedAt: new Date().toISOString(),
    orderState: { step:1, isDraft:true, listData:{ ...list('Cobalt'), dataSource:'manual_entry' },
      columnMapping:{ mappedFields:Object.fromEntries(fields.map(k => [k,k])) },
      addressValidation:{ ...validation, orderId:validation.jobId } },
  }))
  assert.ok(switchedDuringCheck)
  assert.ok(verifying.getByText('This draft is closed'))
  clear()
  verifying.unmount()
  assert.equal(paymentLoads, 0)
  assert.deepEqual(denied, [])
  assert.deepEqual(redirects, [])
  assert.equal(requests.length, 0)
  dom.window.close()
  console.log('Verified draft navigation, old replies, queued first saves, unsaved changes and account closure')
}
exercise().catch(e => { console.error(e); process.exitCode = 1 })
