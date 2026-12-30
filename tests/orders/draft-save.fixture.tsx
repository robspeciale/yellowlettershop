// Real order page, visit, editor button, private session and save queue.
// The in-memory server can lose a reply on either side of the write.
import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { JSDOM } from 'jsdom'
import { createElement as h } from 'react'
import type { OrderStepProps } from '@/types/orders'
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
  const alice = { user: { id: randomUUID() }, access_token: 'fictional' }
  const bob = { user: { id: randomUUID() }, access_token: 'other' }
  let account = alice
  let changed!: (event: string, viewer: typeof alice) => void
  let workflow!: ReturnType<typeof useOrderWorkflow>
  const redirects: string[] = []
  const router = {
    back: () => redirects.push('back'),
    replace: (path: string) => redirects.push('replace ' + path),
    push: (path: string) => redirects.push(path),
  }
  stub('next/navigation', { useRouter: () => router, useSearchParams: () => new URLSearchParams(window.location.search) })
  stub('next/dynamic', () => () => null)
  stub('@/utils/supabase/client', { createClient: () => ({ auth: {
    getUser: async () => ({ data: { user: account.user } }),
    getSession: async () => ({ data: { session: account } }),
    onAuthStateChange(listener: typeof changed) {
      changed = listener
      return { data: { subscription: { unsubscribe() {} } } }
    },
  } }) })
  stub('@/components/orders/OrderStepper', { OrderStepper: () => null })
  for (const step of ['AddressValidationStep', 'DesignAndContentStep', 'CampaignSettingsStep', 'ReviewApprovalStep']) {
    stub('@/components/orders/steps/' + step, { [step]: () => null })
  }
  const { useOrderWorkflow: useFlow } = await import('@/components/orders/OrderProvider')
  const { DesignCustomizerStep } = await import('@/components/orders/steps/DesignCustomizerStep')
  function Step(props: OrderStepProps) {
    workflow = useFlow()
    return h('div', null, workflow.orderState.listData?.manualRecords?.[0]?.first_name,
      h(DesignCustomizerStep, props))
  }
  stub('@/components/orders/steps/DataAndMappingStep', { DataAndMappingStep: Step })
  const Page = (await import('@/app/orders/new/page')).default

  const base = '/api/orders/drafts'
  type Row = { updatedAt: string; orderState: { listData: { manualRecords: { first_name: string }[] } } }
  const db = new Map<string, Row>()
  const denied: string[] = [], events: string[] = []
  let delayWrite = false, delayRead = false, drop = false, skip = false, outage = false
  let finish!: () => void
  let clock = 0
  let lastInsert: string | undefined, destination: string | undefined
  globalThis.fetch = async (path, init = {}) => {
    const url = String(path)
    if (url === '/api/contact-cards') return Response.json([])
    const headers = new Headers(init.headers)
    if (headers.get('X-YLS-Viewer') !== alice.user.id || headers.get('authorization') !== 'Bearer fictional' ||
        init.mode !== 'same-origin' || init.redirect !== 'error' || init.cache !== 'no-store' || !init.signal) {
      denied.push('scope')
      throw Error('Unexpected request')
    }
    if (url === base && init.method === 'POST') {
      const { orderId, creationId, expectedUpdate, orderState } = JSON.parse(String(init.body))
      const id = orderId ?? creationId
      if (!id || (!!creationId === !!orderId)) denied.push('identity')
      if (creationId) {
        lastInsert = creationId
        if (new URLSearchParams(window.location.search).get('draftId') !== (destination ?? id)) denied.push('reload link')
      }
      events.push(creationId ? 'insert' : 'update')
      if (delayWrite) {
        delayWrite = false
        await new Promise<void>(resolve => { finish = resolve })
      }
      if (skip) { skip = false; throw Error('Request lost') }
      if (db.get(id)?.updatedAt !== expectedUpdate) return new Response(null, { status: 409 })
      const updatedAt = new Date(Date.UTC(2026, 11, 1, 0, 0, ++clock)).toISOString()
      db.set(id, { orderState, updatedAt })
      if (drop) { drop = false; throw Error('Reply lost') }
      return Response.json({ orderId: id, updatedAt })
    }
    if (url.startsWith(base + '/') && (init.method ?? 'GET') === 'GET') {
      events.push('read')
      if (delayRead) {
        delayRead = false
        await new Promise<void>(resolve => { finish = resolve })
      }
      if (outage) return new Response(null, { status: 503 })
      const row = db.get(url.slice(base.length + 1))
      return row ? Response.json(row) : new Response(null, { status: 404 })
    }
    denied.push('route')
    throw Error('Unexpected operation')
  }

  let view = render(h(Page))
  const current = () => new URLSearchParams(window.location.search).get('draftId')!
  const edit = (first_name: string) => act(async () => workflow.updateOrderState({
    listData: { useMailingData: true, manualRecords: [
      { first_name, last_name: 'Example', address_line_1: '1 Paper Lane', city: 'Town', state: 'MA', zip_code: '01234' },
    ] },
  }))
  const click = (name: string) => act(async () => { fireEvent.click(view.getAllByRole('button', { name })[0]) })
  const flush = () => act(async () => { finish() })
  const reload = async () => {
    view.unmount()
    view = render(h(Page))
    await act(async () => {})
  }
  const name = () => db.get(current())?.orderState.listData.manualRecords[0].first_name
  await act(async () => {})
  await edit('Amber')
  delayWrite = drop = true
  await click('Save draft')
  const id = current()
  assert.match(id, /^[a-f0-9-]{36}$/)
  assert.doesNotMatch(window.location.href + JSON.stringify(window.history.state), /Amber|Paper|01234|fictional/)
  await act(async () => view.rerender(h(Page)))
  await edit('Jade')
  await click('Save draft')
  assert.deepEqual(events, ['insert'])
  await flush()
  assert.deepEqual(events.splice(0), ['insert', 'read', 'update'])
  assert.equal(current(), id)
  assert.equal(db.size, 1)
  assert.equal(name(), 'Jade')
  await reload()
  assert.ok(view.getByText('Jade'))
  assert.deepEqual(events.splice(0), ['read'])

  await edit('Iris')
  delayWrite = true
  await click('Open Designer')
  await edit('Blue')
  await flush()
  assert.deepEqual(redirects, [], 'do not leave with a pending change')
  assert.equal(name(), 'Iris')
  assert.ok(view.getByText('Blue'))
  await click('Open Designer')
  assert.equal(redirects.shift(), '/design/customize?draftId=' + id)
  assert.equal(name(), 'Blue')
  assert.deepEqual(events.splice(0), ['update', 'update'])

  await edit('Rose')
  delayWrite = drop = true
  await click('Back')
  await click('Back')
  assert.equal(redirects.length, 0)
  await flush()
  assert.deepEqual(events.splice(0), ['update', 'read'])
  assert.deepEqual(redirects.splice(0), ['back'])
  assert.equal(name(), 'Rose')

  view.unmount()
  window.history.replaceState(null, '', '/orders/new')
  view = render(h(Page))
  await act(async () => {})
  await edit('Lime')
  skip = outage = true
  await click('Save draft')
  const missing = current()
  assert.notEqual(missing, id)
  assert.ok(view.getByText(/could not confirm the save/))
  await click('Back')
  assert.deepEqual(redirects, [])
  assert.deepEqual(events.splice(0), ['insert', 'read'])
  outage = false
  await click('Save draft')
  assert.deepEqual(events.splice(0), ['read', 'insert'])
  assert.equal(current(), missing)
  assert.equal(db.size, 2)
  assert.equal(name(), 'Lime')

  await edit('Sky')
  drop = outage = true
  await click('Save draft')
  assert.deepEqual(events.splice(0), ['update', 'read'])
  outage = false
  await reload()
  assert.ok(view.getByText('Sky'))
  assert.deepEqual(events.splice(0), ['read'])
  assert.equal(db.size, 2)

  // Switching before debounce can initiate the very first save while the
  // address bar already belongs to a different order. Keep that destination
  // intact, then link the original UUID if we return and recover.
  for (const committed of [true, false]) {
    view.unmount()
    window.history.replaceState(null, '', '/orders/new?source=quick_order')
    view = render(h(Page))
    await act(async () => {})
    const value = committed ? 'Aqua' : 'Golden'
    await edit(value)
    outage = true
    drop = committed
    skip = !committed
    destination = id
    window.history.replaceState(null, '', '/orders/new?draftId=' + id)
    await act(async () => view.rerender(h(Page)))
    assert.equal(current(), id)
    assert.deepEqual(events.splice(0), ['insert', 'read'])
    const prior = lastInsert
    assert.ok(prior && prior !== id)
    await click('Return to current order')
    assert.deepEqual(redirects.splice(0), ['replace /orders/new?source=quick_order'])
    destination = undefined
    window.history.replaceState(null, '', '/orders/new?source=quick_order')
    await act(async () => view.rerender(h(Page)))
    assert.ok(view.getByText(value))
    outage = false
    await click('Save draft')
    assert.equal(current(), prior, 'link the recovered draft after an interrupted switch')
    assert.deepEqual(events.splice(0), committed ? ['read'] : ['read', 'insert'])
    assert.equal(lastInsert, prior)
    await reload()
    assert.deepEqual(events.splice(0), ['read'])
    assert.ok(view.getByText(value))
    assert.equal(name(), value)
  }

  await edit('Coral')
  drop = delayRead = true
  await click('Open Designer')
  account = bob
  await act(async () => changed('SIGNED_IN', bob))
  await flush()
  assert.ok(view.getByText('This draft is closed'))
  assert.doesNotMatch(document.body.textContent ?? '', /Sky|Coral|Paper|Jade/)
  assert.deepEqual(events, ['update', 'read'])
  assert.deepEqual(redirects, [])
  assert.deepEqual(denied, [])
  view.unmount()
  dom.window.close()
  console.log('Verified the original draft, queued edits, reload, navigation and account switch')
}
exercise().catch(error => { console.error(error); process.exitCode = 1 })
