// Isolate React, the private account boundary and deferred replies from all other tests.
import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { mock } from 'node:test'
import { JSDOM } from 'jsdom'
import { createElement as el } from 'react'
import type { OrderState, OrderStepProps } from '@/types/orders'
import * as client from '@/utils/supabase/client'
import { senderRow, senderSelection } from './sender-card.fixture'

const alice = { user: { id: randomUUID() }, access_token: 'fictional' }
const selected = senderSelection(alice.user.id, randomUUID())
const row = senderRow(selected.contactCardData)
const other = senderRow(senderSelection(alice.user.id, randomUUID(), 'Second').contactCardData)
const initial: Partial<OrderState> = {
  step: 3, orderId: randomUUID(), contactCard: selected,
  listData: { useMailingData: true, selectedListId: randomUUID(), totalRecords: 2 },
  addressValidation: { orderId: randomUUID(), validatedAt: new Date(), validationMode: 'skipped_dev',
    totalRecords: 2, deliverableRecords: 2, undeliverableRecords: 0, validationReport: [] },
  design: { designId: randomUUID(), designJson: { formatId: 'postcard_4x6', orientation: 'landscape',
    pages: { front: [{ id: 'example', type: 'text', content: 'Sample' }], back: [] } },
    isCustomDesign: true, variablesUsed: [] },
  mailingOptions: { serviceLevel: 'full_service', includePostage: true, postageType: 'first_class_forever',
    mailPieceFormat: 'postcard_4x6', paperStock: 'standard_14pt', finish: 'matte', shippingAddress: selected.contactCardData.address },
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
  const { ContactCardsStep } = await import('@/components/orders/steps/ContactCardsStep')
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
  const calls: { signal: AbortSignal; auth: string | null; reply: (response: Response) => void }[] = []
  const unexpected: string[] = []
  mock.method(globalThis, 'fetch', (url: string, options: RequestInit = {}) => {
    if (url === '/api/orders/drafts') return Promise.resolve(Response.json({
      orderId: initial.orderId, updatedAt: new Date().toISOString(),
    }))
    if (url !== '/api/contact-cards' || (options.method || 'GET') !== 'GET') {
      unexpected.push(url)
      return Promise.resolve(new Response(null, { status: 503 }))
    }
    return new Promise<Response>(reply => calls.push({
      signal: options.signal!, auth: new Headers(options.headers).get('Authorization'), reply,
    }))
  })
  function Sender() {
    session = useDraftSession()
    workflow = useOrderWorkflow()
    return el(ContactCardsStep, { orderState: workflow.orderState } as OrderStepProps)
  }
  const view = render(el(PrivateDraftSession, { children: el(OrderProvider, {
    initialState: initial, children: () => el(Sender),
  }) }))
  await act(async () => {})
  const respond = async (rows: unknown[], status = 200, call = calls.at(-1)!) => {
    assert.equal(call.auth, 'Bearer fictional')
    await act(async () => call.reply(Response.json(rows, { status })))
  }
  const focus = async () => {
    const count = calls.length
    await act(async () => { window.dispatchEvent(new Event('focus')) })
    assert.ok(calls.length > count)
    assert.equal(workflow.validateCurrentStep().canProceed, false)
  }
  const click = (name: string | RegExp) => act(async () => { fireEvent.click(view.getByRole('button', { name })) })
  const held = () => {
    assert.equal(workflow.validateCurrentStep().canProceed, false)
    assert.equal(view.queryByText('Selected Contact Card'), null)
    assert.equal(workflow.orderState.design?.designId, initial.design?.designId)
  }
  assert.equal(workflow.validateCurrentStep().canProceed, false, 'Wait for current sender data')
  await respond([row, { ...other, is_default: true }])
  assert.equal(workflow.validateCurrentStep().canProceed, true)
  assert.ok(view.getByText('Selected Contact Card'))
  const challengeCheck = workflow.senders.verified
  await focus()
  assert.equal(challengeCheck(), false)
  await respond([{ ...row, is_default: true, updated_at: new Date().toISOString() }, other])
  assert.equal(workflow.validateCurrentStep().canProceed, true)
  assert.equal(challengeCheck(), true, 'A completed unchanged recheck can continue the original action')
  await focus()
  const late = calls.at(-1)!
  await focus()
  assert.ok(late.signal.aborted)
  const changed = { ...row, street_address: '200 NEW STREET' }
  await respond([changed, { ...other, is_default: true }])
  held()
  await respond([row], 200, late)
  held()
  assert.equal(workflow.orderState.contactCard?.contactCardData.address.address_line_1, row.street_address)
  assert.equal(workflow.orderState.contactCard?.contactCardId, row.id)
  assert.match(document.body.textContent!, /changed|again/i)
  const choose = view.getByRole('button', { name: /Fictional Sender/i })
  await act(async () => { fireEvent.keyDown(choose, { key: 'Enter' }) })
  assert.equal(workflow.orderState.contactCard?.contactCardData.address.address_line_1, changed.street_address)
  assert.equal(workflow.orderState.mailingOptions?.shippingAddress, undefined)
  assert.equal(workflow.orderState.pricing, undefined)
  assert.equal(workflow.orderState.approval, undefined)
  assert.equal(workflow.validateCurrentStep().canProceed, true)
  await focus()
  await respond([{ ...other, is_default: true }])
  held()
  assert.equal(workflow.orderState.contactCard?.contactCardId, row.id)
  // Restoring a deleted record cannot silently reinstate a previously rejected choice.
  await focus()
  await respond([changed, { ...other, is_default: true }])
  held()
  await click(/Fictional Second/i)
  assert.equal(workflow.orderState.contactCard?.contactCardId, other.id)
  assert.equal(workflow.validateCurrentStep().canProceed, true)
  const interrupted = workflow.senders.verified
  await focus()
  await respond([], 503)
  held()
  await click(/Try again/i)
  await respond([{ ...row, user_id: randomUUID() }])
  held()
  assert.doesNotMatch(document.body.textContent!, /Fictional Sender/)
  await click(/Try again/i)
  await respond([other])
  assert.equal(workflow.validateCurrentStep().canProceed, true)
  assert.equal(interrupted(), false, 'Retry cannot revive an action interrupted by a failed check')
  assert.equal(challengeCheck(), false)
  for (const path of ['/api/contact-cards/other', '/api/contact-cards?team=another', '/api/payments/intent']) {
    await assert.rejects(session.request(path), /Unexpected draft/)
  }
  await assert.rejects(session.request('/api/contact-cards', { method: 'DELETE' }), /Unexpected draft/)
  await focus()
  const final = calls.at(-1)!
  await act(async () => notify('SIGNED_IN', { ...alice, user: { id: randomUUID() } }))
  assert.ok(final.signal.aborted)
  await respond([other])
  assert.ok(view.getByText('This draft is closed'))
  assert.doesNotMatch(document.body.textContent!, /Fictional|100 EXAMPLE|NEW STREET/)
  assert.deepEqual(unexpected, [])
  view.unmount()
  dom.window.close()
  console.log('Verified sender selection and account changes')
}

void exercise().catch(error => { console.error(error); process.exit(1) })
