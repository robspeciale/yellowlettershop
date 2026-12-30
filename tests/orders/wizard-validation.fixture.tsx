// Private account, real order provider, simulated local-only responses.
import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { mock } from 'node:test'
import { JSDOM } from 'jsdom'
import { createElement as el } from 'react'
import type { OrderState } from '@/types/orders'
import * as client from '@/utils/supabase/client'
import { viewerHeader } from '@/lib/orders/history-page'
import { resultForDraft } from '@/lib/orders/wizard-validation'

const alice = { user: { id: randomUUID() }, access_token: 'fictional' }
const bob = { user: { id: randomUUID() }, access_token: 'second' }
const names = ['first_name', 'last_name', 'address_line_1', 'address_line_2', 'city', 'state', 'zip_code']
const records = [1, 2].map(n => ({
  id: randomUUID(), first_name: 'Fictional', last_name: 'Customer', address_line_1: n + ' Example Ave',
  address_line_2: 'Apt 02', city: 'Example', state: 'MA', zip_code: '01234',
}))
const initial: Partial<OrderState> = {
  orderId: randomUUID(), step: 2, isDraft: true,
  listData: { useMailingData: true, dataSource: 'manual_entry', manualRecords: records },
  columnMapping: {
    sourceColumns: names, previewData: [], requiredFields: names, optionalFields: [],
    mappedFields: Object.fromEntries(names.map(k => [k, k])), isComplete: true, recordCount: 2,
  },
}
const receipt = { jobId: randomUUID(), status: 'completed' as const, validationMode: 'live' as const, totalRecords: 2,
  deliverableRecords: 1, undeliverableRecords: 1, validatedAt: new Date(Date.now() - 1000).toISOString(), reused: true }
const rejected = { id: records[1].id, position: 2, is_deliverable: false, address_line_1: '2 Example Ave',
  address_line_2: 'Apt 02', city: 'Example', state: 'MA', zip: '01234',
  validation_errors: ['Review the address before mailing.'] }
const report = { orderId: receipt.jobId, receipt, page: 1, records: [rejected] }
const upload = '/api/accuzip/upload', lookup = '/api/accuzip/results/' + receipt.jobId
const response = (data: unknown, status = 200) => Response.json(data, { status, headers: { [viewerHeader]: 'matched' } })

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
  const { AddressValidationStep } = await import('@/components/orders/steps/AddressValidationStep')
  let workflow!: ReturnType<typeof useOrderWorkflow>
  let session!: ReturnType<typeof useDraftSession>
  let account = alice
  let notify!: (event: string, user: typeof alice | null) => void
  mock.method(client, 'createClient', () => ({ auth: {
    getUser: async () => ({ data: { user: account.user } }),
    getSession: async () => ({ data: { session: account } }),
    onAuthStateChange(fn: typeof notify) {
      notify = fn
      return { data: { subscription: { unsubscribe() {} } } }
    },
  } }))
  const pending: { url: string; body: string; signal: AbortSignal; send: (value: Response) => void }[] = []
  const unexpected: string[] = []
  const calls: string[] = []
  const writes: OrderState[] = []
  const draft = '/api/orders/drafts/' + initial.orderId
  mock.method(globalThis, 'fetch', (url: string, options: RequestInit = {}) => {
    if (url === '/api/orders/drafts') {
      writes.push(JSON.parse(String(options.body)).orderState)
      return Promise.resolve(Response.json({ orderId: initial.orderId, updatedAt: new Date().toISOString() }))
    }
    if (url === '/api/contact-cards') return Promise.resolve(Response.json([]))
    const headers = new Headers(options.headers)
    if ((![upload, lookup, draft].includes(url)) || headers.get('authorization') !== 'Bearer fictional' ||
        (url !== draft && (options.method !== 'POST' || headers.get(viewerHeader) !== alice.user.id)) ||
        options.redirect !== 'error' || options.mode !== 'same-origin' || options.cache !== 'no-store') {
      unexpected.push(url)
      return Promise.resolve(new Response(null, { status: 503 }))
    }
    calls.push(url)
    return new Promise<Response>(send => pending.push({
      url, send, body: String(options.body ?? ''), signal: options.signal!,
    }))
  })
  function Content() {
    workflow = useOrderWorkflow()
    session = useDraftSession()
    if (workflow.orderState.step !== 2) return el('p', null, 'Other step')
    return el(AddressValidationStep, {
      orderState: workflow.orderState, onUpdateState: workflow.updateOrderState,
      validation: workflow.validateCurrentStep(), onSaveDraft: workflow.saveDraft,
      onNext: workflow.nextStep, onBack: workflow.previousStep,
    })
  }
  const tree = (key: number) => el(PrivateDraftSession, {
    key, children: el(OrderProvider, { initialState: initial, children: () => el(Content) }),
  })
  const view = render(tree(0))
  const click = async (name: RegExp) => act(async () => { fireEvent.click(view.getByRole('button', { name })) })
  const start = () => click(/Start Address Validation/)
  const issues = () => click(/1 undeliverable address/)
  const reply = async (url: string, value: Response, command?: string) => {
    const next = pending.shift()
    assert.equal(next?.url, url)
    if (command) assert.equal(JSON.parse(next!.body).view, command)
    await act(async () => next!.send(value))
  }
  const ready = () => workflow.validateCurrentStep().canProceed
  const heldJob = () => workflow.orderState.validationReview?.orderId
  const update = async (patch: Partial<OrderState>) => act(async () => { workflow.updateOrderState(patch) })
  const clear = () => assert.doesNotMatch(document.body.textContent ?? '', /Apt 02|Example Ave|private detail/)
  let key = 0
  const reset = async () => {
    await act(async () => view.rerender(tree(++key)))
    assert.equal(ready(), false)
    clear()
  }
  await act(async () => {})
  for (const path of [upload, lookup, lookup + '?copy', lookup + '/other', '/api/accuzip/results/no-reference']) {
    await assert.rejects(session.request(path), /Unexpected draft/)
    if (path !== upload && path !== lookup) await assert.rejects(session.request(path, { method: 'POST' }), /Unexpected draft/)
  }
  await start()
  assert.deepEqual(JSON.parse(pending[0].body).listData.records, records)
  assert.equal(ready(), false)
  await reply(upload, response(receipt))
  assert.equal(ready(), false)
  const saveHeld = async () => {
    await act(async () => { await workflow.saveDraft() })
    const held = writes[writes.length - 1]
    assert.equal(held.validationReview?.orderId, receipt.jobId, 'retry survives draft save')
    assert.equal(held.addressValidation, undefined)
    assert.equal(held.accuzipValidation, undefined)
    assert.equal(held.step, 2)
    return held
  }
  await saveHeld()
  await reply(lookup, response({ error: 'private detail' }, 503), 'summary')
  assert.equal(ready(), false)
  clear()
  const reopenHeld = async (orderState: OrderState) => {
    await reset()
    let loading!: Promise<unknown>
    await act(async () => { loading = workflow.loadDraft(initial.orderId!) })
    await reply(draft, Response.json({ orderState, updatedAt: new Date().toISOString() }))
    await loading
    clear()
    assert.equal(ready(), false)
    assert.equal(pending.length, 0)
    assert.equal(view.queryByRole('button', { name: /Start Address/ }), null)
    assert.ok(view.getByRole('button', { name: /Review saved result/ }))
  }
  await reopenHeld(await saveHeld())
  await click(/Review saved result/)
  await reply(lookup, response(receipt), 'summary')
  assert.deepEqual(calls, [upload, lookup, draft, lookup])
  assert.equal(workflow.orderState.validationReview, undefined)
  assert.equal(ready(), true)
  const priorNext = workflow.goToStep
  await issues()
  assert.equal(ready(), false)
  await act(async () => { priorNext(3); workflow.goToStep(3) })
  assert.equal(workflow.orderState.step, 2)
  await reply(lookup, response({ error: 'private detail' }, 503), 'issues')
  await reopenHeld(await saveHeld())
  await click(/Review saved result/)
  await reply(lookup, response(receipt), 'summary')
  assert.equal(calls.filter(url => url === upload).length, 1)
  await issues()
  await reply(lookup, response(report), 'issues')
  assert.equal(ready(), true)
  assert.match(document.body.textContent!, /2 Example Ave, Apt 02, Example, MA, 01234/)
  await issues()
  clear()
  await issues()
  await issues()
  assert.ok(pending[0].signal.aborted)
  assert.equal(ready(), true)
  await reply(lookup, response(report), 'issues')
  clear()
  await issues()
  await reply(lookup, response({ ...report, records: [{ ...rejected, id: 'wrong', email: 'private detail' }] }), 'issues')
  assert.equal(ready(), false)
  clear()
  await click(/Review saved result/)
  await reply(lookup, response(receipt))
  assert.ok(ready())
  for (const patch of [{ id: randomUUID() }, { position: 1 }, { address_line_2: 'Apt 01' }]) {
    await issues()
    await reply(lookup, response({ ...report, records: [{ ...rejected, ...patch }] }))
    assert.equal(ready(), false)
    clear()
    await click(/Review saved result/)
    await reply(lookup, response(receipt))
    assert.ok(ready())
  }
  const time = mock.method(Date, 'now', () => Date.parse(receipt.validatedAt) + 86_400_000)
  assert.equal(ready(), false)
  await act(async () => {
    workflow.goToStep(3)
    window.dispatchEvent(new Event('focus'))
  })
  time.mock.restore()
  assert.equal(workflow.orderState.step, 2)
  assert.equal(workflow.orderState.addressValidation, undefined)
  clear()

  await reset()
  await start()
  await reply(upload, response(receipt))
  await reply(lookup, response({}, 503))
  await reopenHeld(await saveHeld())
  const later = mock.method(Date, 'now', () => Date.parse(receipt.validatedAt) + 86_400_000)
  await act(async () => { window.dispatchEvent(new Event('focus')) })
  later.mock.restore()
  assert.equal(workflow.orderState.validationReview, undefined)
  assert.equal(view.queryByRole('button', { name: /Review saved/ }), null)
  assert.equal(ready(), false)
  assert.equal(pending.length, 0)

  for (const bad of [
    Response.json(receipt), response({ ...receipt, validatedAt: new Date(0).toISOString() }),
    response({ ...receipt, totalRecords: 3, deliverableRecords: 2 }),
    response({ ...receipt, jobId: 'wrong' }), response({ ...receipt, undeliverableRecords: 0 }),
    ...[409, 429, 503].map(status => response({ error: 'private detail' }, status)),
  ]) {
    await reset()
    await start()
    await reply(upload, bad)
    assert.equal(pending.length, 0)
    assert.equal(ready(), false)
    assert.ok(view.getByRole('alert'))
    clear()
  }

  await reset()
  await start()
  await reply(upload, response(receipt))
  await reply(lookup, response({ ...receipt, jobId: randomUUID() }))
  assert.equal(ready(), false)
  assert.equal(pending.length, 0)

  for (const selection of ['list', 'columns', 'job']) {
    await reset()
    await start()
    if (selection !== 'list') await reply(upload, response(receipt))
    if (selection === 'list') {
      await update({ listData: { ...initial.listData!, manualRecords: [...records].reverse() } })
    } else if (selection === 'columns') {
      await update({ columnMapping: { ...initial.columnMapping!,
        mappedFields: { ...initial.columnMapping!.mappedFields, city: 'other' } } })
    } else {
      await act(async () => workflow.goToStep(1))
    }
    assert.ok(pending[0].signal.aborted)
    await reply(selection === 'list' ? upload : lookup, response(receipt))
    assert.equal(workflow.orderState.addressValidation, undefined)
    assert.equal(heldJob(), selection === 'job' ? receipt.jobId : undefined)
    assert.equal(pending.length, 0)
  }

  await reset()
  const many = Array.from({ length: 21 }, (_, i) => ({
    ...records[1], id: randomUUID(), address_line_1: (300 + i) + ' Paper Avenue',
  }))
  const manyReceipt = { ...receipt, totalRecords: 21, deliverableRecords: 0, undeliverableRecords: 21 }
  const page = (index: number) => ({
    orderId: receipt.jobId, receipt: manyReceipt, page: index, records: many.map((row, i) => ({
      ...rejected, position: i + 1, id: row.id, address_line_1: row.address_line_1,
    })).slice((index - 1) * 20, index * 20),
  })
  await update({ listData: { ...initial.listData!, manualRecords: many },
    columnMapping: { ...initial.columnMapping!, recordCount: 21 } })
  await start()
  await reply(upload, response(manyReceipt))
  await reply(lookup, response(manyReceipt))
  await click(/21 undeliverable/)
  assert.equal(JSON.parse(pending[0].body).page, 1)
  await reply(lookup, response(page(1)), 'issues')
  assert.match(document.body.textContent!, /319 Paper Avenue/)
  assert.doesNotMatch(document.body.textContent!, /320 Paper Avenue/)
  await click(/Next addresses/)
  assert.doesNotMatch(document.body.textContent!, /Paper Avenue/)
  assert.equal(JSON.parse(pending[0].body).page, 2)
  await reply(lookup, response(page(2)), 'issues')
  assert.match(document.body.textContent!, /320 Paper Avenue/)
  assert.doesNotMatch(document.body.textContent!, /319 Paper Avenue/)
  await click(/Previous/)
  assert.equal(JSON.parse(pending[0].body).page, 1)
  await reply(lookup, response(page(2)), 'issues')
  assert.ok(view.getByRole('alert'))
  assert.doesNotMatch(document.body.textContent!, /Paper Avenue/)

  await reset()
  const empty = { ...receipt, deliverableRecords: 0, undeliverableRecords: 2 }
  await start()
  await reply(upload, response(empty))
  await reply(lookup, response(empty))
  assert.equal(ready(), false)
  assert.ok(view.getByRole('button', { name: /2 undeliverable/ }))

  const local = { ...receipt, validationMode: 'skipped_dev', deliverableRecords: 2, undeliverableRecords: 0, reused: false }
  await click(/Re-validate/)
  await reply(upload, response(local))
  await reply(lookup, response(local))
  assert.ok(ready())
  assert.match(document.body.textContent!, /unverified/)

  const saved = { ...initial, addressValidation: resultForDraft(receipt), step: 3 }
  async function open(value: Response) {
    const before = calls.length
    let loading!: Promise<unknown>
    await act(async () => { loading = workflow.loadDraft(initial.orderId!) })
    await reply(draft, Response.json({ orderState: saved, updatedAt: new Date().toISOString() }))
    await reply(lookup, value, 'summary')
    await loading
    assert.deepEqual(calls.slice(before), [draft, lookup])
  }
  await open(response({ error: 'private detail' }, 409))
  assert.equal(workflow.orderState.step, 2)
  assert.equal(ready(), false)
  clear()
  await open(response(receipt))
  assert.equal(workflow.orderState.step, 3)

  await reset()
  await start()
  await reply(upload, response(receipt))
  await reply(lookup, response(receipt))
  await issues()
  await reply(lookup, response(report))
  assert.match(document.body.textContent!, /Apt 02/)
  await act(async () => notify('SIGNED_OUT', null))
  clear()
  assert.ok(session.signal.aborted)
  await reset()
  await start()
  await reply(upload, response(receipt))
  await reply(lookup, response(receipt))
  await issues()
  await act(async () => { account = bob; notify('SIGNED_IN', bob) })
  assert.ok(pending[0].signal.aborted)
  await reply(lookup, response(report))
  clear()
  assert.deepEqual(unexpected, [])
  assert.equal(pending.length, 0)
  view.unmount()
  dom.window.close()
  console.log('Verified private wizard results, interrupted reads, expiry and account changes')
}

exercise().catch(e => { console.error(e); process.exitCode = 1 })
