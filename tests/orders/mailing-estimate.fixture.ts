// Isolate React, the private account boundary and deferred replies from all other tests.
import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { mock } from 'node:test'
import { JSDOM } from 'jsdom'
import { createElement as el } from 'react'
import { NextRequest } from 'next/server'
import type { OrderState, OrderStepProps } from '@/types/orders'
import type { EstimateRequest } from '@/lib/orders/mailing-estimate'
import * as client from '@/utils/supabase/client'
import { senderRow } from './sender-card.fixture'

const path = '/api/orders/calculate-pricing'
const alice = { user: { id: randomUUID() }, access_token: 'fictional' }
const senderId = randomUUID()
const address = { address_line_1: '100 EXAMPLE WAY', city: 'BOSTON', state: 'MA', zip_code: '02108' }
const options = {
  serviceLevel: 'full_service', includePostage: true, postageType: 'first_class_forever',
  mailPieceFormat: 'postcard_4x6', paperStock: 'standard_14pt', finish: 'matte', shippingAddress: address,
} as const
const initial: Partial<OrderState> = {
  listData: { useMailingData: true, selectedListId: randomUUID(), totalRecords: 2 },
  step: 4, orderId: randomUUID(), mailingOptions: options,
  campaignOptions: { isSplitCampaign: false, isRepeating: false },
  accuzipValidation: { validationMode: 'skipped_dev', deliverableRecords: 2, totalRecords: 2,
    undeliverableRecords: 0, validationReport: [], validatedAt: new Date(), orderId: randomUUID() },
  contactCard: { contactCardId: senderId, contactCardData: { firstName: 'Fictional', lastName: 'Sender',
    id: senderId, userId: alice.user.id, address, email: 'fictional@example.invalid', phone: '202-555-0109',
    isDefault: true, createdAt: new Date(0), updatedAt: new Date(0) } },
  design: { designId: randomUUID(), designJson: { formatId: 'postcard_4x6', orientation: 'landscape',
    pages: { front: [{ id: 'example', type: 'text', content: 'Sample' }], back: [] } },
    isCustomDesign: true, variablesUsed: [] },
}

// Real route and pricing arithmetic, with local service boundaries only.
async function route() {
  const replace = (path: string, exports: object) => {
    const id = require.resolve(path)
    require.cache[id] = { id, filename: id, loaded: true, exports } as NodeModule
  }
  replace('@/lib/auth/middleware', { withAuth: (fn: unknown) => fn })
  replace('@/utils/supabase/service', { createClient: () => ({}) })
  replace('@/lib/orders/pricing-config', { loadPricingConfig: async () => ({
    forProduct: () => ({
      printing: { postcard_4x6: 60 }, paperStock: { standard_14pt: 0 }, finish: { matte: 0, gloss: 2 },
      postage: { first_class_forever: 65 }, shipping: { full_service: { base: 0, perPiece: 0 } },
      volumeDiscounts: [],
    }),
  }) })
  let available = false
  replace('@/lib/orders/production-check', {
    approvedProduct: () => available ? { orientation: 'landscape' } : undefined, approvedPrinter: async () => true,
  })
  const { POST } = await import('../../app/api/orders/calculate-pricing/route')
  return async (input: object, status = 200, offer = true) => {
    available = offer
    const response = await POST(new NextRequest('http://localhost' + path,
      { method: 'POST', body: JSON.stringify(input) }), {})
    assert.equal(response.status, status)
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
    return response
  }
}

async function exercise() {
  const dom = new JSDOM('<!doctype html><body></body>', {
    url: 'http://127.0.0.1:3010/orders/new', pretendToBeVisual: true,
  })
  for (const key of ['window', 'document', 'Node', 'HTMLElement', 'HTMLButtonElement', 'HTMLInputElement',
    'MutationObserver', 'Event', 'CustomEvent', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame'] as const) {
    Object.defineProperty(globalThis, key, { configurable: true, value: dom.window[key] })
  }
  Object.defineProperty(globalThis, 'ResizeObserver', { value: class { observe() {} unobserve() {} disconnect() {} } })
  const { act, render, fireEvent } = await import('@testing-library/react/pure')
  const router = { replace: mock.fn() }
  const nav = require.resolve('next/navigation')
  require.cache[nav] = { id: nav, filename: nav, loaded: true, exports: { useRouter: () => router } } as NodeModule
  const { PrivateDraftSession, useDraftSession } = await import('@/components/orders/private-draft-session')
  const { OrderProvider, useOrderWorkflow } = await import('@/components/orders/OrderProvider')
  const { CampaignSettingsStep } = await import('@/components/orders/steps/CampaignSettingsStep')
  let workflow!: ReturnType<typeof useOrderWorkflow>
  let session!: ReturnType<typeof useDraftSession>
  let notify!: (event: string, session: typeof alice | null) => void
  const auth = {
    onAuthStateChange(fn: typeof notify) {
      notify = fn
      return { data: { subscription: { unsubscribe() {} } } }
    },
    getUser: async () => ({ data: { user: alice.user } }),
    getSession: async () => ({ data: { session: alice } }),
  }
  mock.method(client, 'createClient', () => ({ auth }))
  const calls: Array<{ data: EstimateRequest; signal: AbortSignal; finish: (reply: Response) => void;
    fail: (error: Error) => void }> = []
  const drafts: OrderState[] = []
  const other: string[] = []
  mock.method(globalThis, 'fetch', (url: string, opts: RequestInit & { body: string; signal: AbortSignal; headers: Headers }) => {
    if (url === '/api/contact-cards') {
      assert.equal(opts.headers.get('authorization'), 'Bearer fictional')
      return Promise.resolve(Response.json([senderRow(initial.contactCard!.contactCardData)]))
    }
    if (url === '/api/orders/catalog') {
      assert.equal(opts.headers.get('authorization'), 'Bearer fictional')
      assert.equal(opts.cache, 'no-store')
      return Promise.resolve(Response.json({ product: null }))
    }
    if (url === '/api/orders/drafts') {
      drafts.push(JSON.parse(opts.body).orderState)
      return Promise.resolve(Response.json({ orderId: initial.orderId, updatedAt: new Date().toISOString() }))
    }
    if (url !== path) {
      other.push(url)
      return Promise.resolve(new Response(null, { status: 503 }))
    }
    assert.equal(opts.method, 'POST')
    assert.equal(opts.headers.get('authorization'), 'Bearer fictional')
    assert.equal(opts.mode, 'same-origin')
    assert.equal(opts.redirect, 'error')
    assert.equal(opts.cache, 'no-store')
    assert.doesNotMatch(opts.body, /shippingAddress|contactCard|EXAMPLE|Sender|designId|orderId|pages|pricing|approval/)
    // Ignore abort here so stale replies really arrive.
    return new Promise<Response>((finish, fail) => calls.push({ data: JSON.parse(opts.body), signal: opts.signal, finish, fail }))
  })
  function Settings() {
    workflow = useOrderWorkflow()
    session = useDraftSession()
    const orderState = workflow.orderState
    if (orderState.step !== 4) return null
    return el(CampaignSettingsStep, { orderState } as OrderStepProps)
  }
  const post = await route()
  const view = render(el(PrivateDraftSession, { children: el(OrderProvider, {
    initialState: initial, children: () => el(Settings),
  }) }))
  await act(async () => {})
  const tab = () => view.getByRole('tab', { name: /Campaign Setup/ })
  const inactive = (priceVisible = false) => {
    assert.equal(workflow.orderState.step, 4)
    assert.ok(view.getByRole('button', { name: /Continue to Campaign Setup/ }).hasAttribute('disabled'))
    assert.ok(tab().hasAttribute('disabled'), 'A disabled mailing button alone must not leave the tab open')
    assert.equal(workflow.validateCurrentStep().canProceed, false)
    assert.doesNotMatch(document.body.textContent ?? '', /Campaign ready|Campaign Summary/)
    if (!priceVisible) assert.doesNotMatch(document.body.textContent ?? '', /Pricing Estimate/)
  }
  const click = (name: string) => act(async () => { fireEvent.click(view.getByRole('button', { name })) })
  const latest = () => calls[calls.length - 1]
  const respond = async (call = latest(), data: object = call.data, status = 200) => {
    const response = await post(data, status)
    await act(async () => call.finish(response))
  }
  const set = (values: Partial<OrderState>) => act(async () => workflow.updateOrderState(values))
  assert.equal(calls.length, 1)
  inactive()
  assert.ok(view.getByText(/Checking the price/))
  assert.deepEqual(await (await session.request('/api/orders/catalog')).json(), { product: null })
  await assert.rejects(session.request(path), /Unexpected draft/)
  await assert.rejects(session.request('/api/orders/catalog', { method: 'POST' }), /Unexpected draft/)
  await assert.rejects(session.request(path + '/unrelated', { method: 'POST' }), /Unexpected draft/)
  const first = latest().data
  await post({ ...first, requestId: 'not a UUID' }, 400)
  await post({ ...first, mailingOptions: options }, 400)
  await post({ ...first, orientation: undefined }, 400)
  await post({ ...first, mailingOptions: { ...first.mailingOptions, finish: undefined } }, 400)
  const legacy = await post({ mailingOptions: options, recordCount: 2 })
  assert.equal((await legacy.json()).selection, undefined)
  await post({ ...first, orientation: 'portrait' }, 409)
  const held = await post(first, 409, false)
  await act(async () => latest().finish(held))
  assert.ok(view.getByText(/printing combination is unavailable/))
  inactive()
  await act(async () => { fireEvent.mouseDown(tab(), { button: 0 }) })
  inactive()
  await act(async () => { workflow.nextStep(); workflow.goToStep(5); workflow.goToStep(6) })
  inactive()
  await set({ step: 5 })
  inactive()
  const submitted = await workflow.submitOrder({ step: 6 })
  assert.equal(submitted.success, false)
  assert.match(submitted.error ?? '', /Review the order/)

  let expire!: () => void
  const originalTimer = window.setTimeout.bind(window)
  const timer = mock.method(window, 'setTimeout', (fn: TimerHandler, delay?: number, ...args: unknown[]) => {
    if (typeof fn === 'function' && delay === 20000) expire = () => fn(...args)
    return originalTimer(fn, delay, ...args)
  })
  await click('Retry estimate')
  timer.mock.restore()
  const timedOut = latest()
  await act(async () => expire())
  assert.ok(timedOut.signal.aborted)
  assert.ok(view.getByText(/timed out/))
  inactive()
  await click('Retry estimate')
  await respond(timedOut)
  inactive()
  assert.notEqual(latest().data.requestId, first.requestId)
  await act(async () => latest().fail(Error('Raw supplier details')))
  inactive()
  assert.doesNotMatch(document.body.textContent ?? '', /Raw supplier/)
  await click('Retry estimate')
  await respond(latest(), first)
  inactive()
  await click('Retry estimate')
  await respond(latest(), { ...latest().data, recordCount: 3 })
  inactive()
  await click('Retry estimate')
  await respond()
  assert.equal(workflow.validateCurrentStep().canProceed, true)
  assert.equal(tab().hasAttribute('disabled'), false)
  assert.ok(view.getByText(/Estimated total \$2.50/))
  assert.equal(workflow.orderState.pricing, undefined)
  const count = calls.length
  await click('Continue to Campaign Setup')
  assert.ok(view.getByText('2 pieces in one mailing.'))
  assert.equal(calls.length, count)
  const oldNext = workflow.nextStep
  // Replace the address check with a new job at identical count on the second tab.
  await set({ accuzipValidation: { ...initial.accuzipValidation!, orderId: randomUUID() } })
  inactive()
  await act(async () => oldNext())
  inactive()
  const original = latest()
  await set({ mailingOptions: { ...options, finish: 'gloss' } })
  const gloss = latest()
  assert.notEqual(original, gloss)
  await set({ mailingOptions: options })
  inactive()
  assert.ok(gloss.signal.aborted && original.signal.aborted)
  await respond(original)
  inactive()
  await respond()
  await respond(gloss)
  assert.ok(view.getByText(/Estimated total \$2.50/))
  assert.doesNotMatch(document.body.textContent ?? '', /\$2\.54/)
  await act(async () => { fireEvent.mouseDown(tab(), { button: 0 }) })
  assert.ok(view.getByText('2 pieces in one mailing.'))
  await click('Back')
  const previous = latest()
  // No stale transition even if an edit and the old Continue arrive together.
  await act(async () => {
    workflow.updateOrderState({ design: { ...initial.design!, designId: randomUUID() } })
    workflow.goToStep(5)
  })
  inactive()
  assert.notEqual(previous, latest())
  await respond()
  await set({ mailingOptions: { ...options, shippingAddress: { ...address, city: '   ' } } })
  await respond()
  inactive(true)
  await click('Use Contact Card Address')
  await respond()
  // A changed service or unknown size needs an explicit choice before a new request.
  const knownSize = latest()
  await set({ mailingOptions: { ...options, mailPieceFormat: 'postcard_6x9' } })
  inactive()
  assert.equal(workflow.orderState.mailingOptions?.mailPieceFormat, 'postcard_6x9')
  assert.equal(knownSize, latest())
  await click('Use saved design size')
  await respond()
  await set({ campaignOptions: undefined })
  const beforeCampaign = calls.length
  await click('Continue to Campaign Setup')
  assert.equal(workflow.validateCurrentStep().canProceed, true)
  assert.equal(calls.length, beforeCampaign)
  await click('Back')
  await set({ campaignOptions: { isRepeating: true, isSplitCampaign: false } })
  await click('Continue to Campaign Setup')
  assert.ok(view.getByRole('button', { name: 'Continue to Review' }).hasAttribute('disabled'))
  await act(async () => workflow.goToStep(5))
  assert.equal(workflow.orderState.step, 4)
  await click('Use one mailing')
  await click('Continue to Review')
  assert.equal(workflow.orderState.step, 5)
  assert.equal(workflow.orderState.pricing, undefined)
  assert.ok(drafts.length)
  assert.ok(drafts.every(draft => !('estimate' in draft) && !draft.pricing && !draft.approval))
  await act(async () => workflow.goToStep(6))
  assert.equal(workflow.orderState.step, 5)
  await act(async () => workflow.previousStep())
  inactive()
  const pending = latest()
  act(() => notify('SIGNED_IN', { user: { id: randomUUID() }, access_token: 'other' }))
  assert.ok(pending.signal.aborted)
  await respond(pending)
  assert.ok(view.getByText('This draft is closed'))
  assert.doesNotMatch(document.body.textContent ?? '', /Pricing Estimate|Fictional|\$2\.50|Campaign Setup/)
  assert.deepEqual(other, [])
  view.unmount()
  dom.window.close()
  console.log('Mailing estimate checks passed')
}

void exercise().catch(error => { console.error(error); process.exit(1) })
