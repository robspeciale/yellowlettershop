import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { mock } from 'node:test'
import { JSDOM } from 'jsdom'
import { describe, it } from 'mocha'
import { createElement as el } from 'react'
import { senderRow, senderSelection } from './sender-card.fixture'
import { designerStorageKey } from '@/components/designer/designer-templates'
import { calculatePricing } from '@/lib/orders/pricing'
import * as client from '@/utils/supabase/client'

// Isolate browser globals, deferred transport and simulated authentication.
if (require.main === module) {
  void exercise().catch(error => { console.error(error); process.exit(1) })
} else {
  describe('Open designer and checkout sessions', () => {
    it('separates local recovery by account and draft without claiming legacy copies', () => {
      const a = randomUUID(), b = randomUUID(), draft = randomUUID()
      const keys = [designerStorageKey(a), designerStorageKey(b), designerStorageKey(a, draft),
        designerStorageKey(b, draft), designerStorageKey(a, randomUUID()), 'yls.design.customize.v1',
        'yls.design.customize.v1.' + draft]
      assert.equal(new Set(keys).size, keys.length)
      assert.equal(designerStorageKey(a, draft), keys[2])
    })
    it('clears open content, blocks stale writes and discards late responses across session boundaries', function () {
      this.timeout(90000)
      const out = execFileSync(process.execPath, ['-r', './tests/setup/register.js', __filename], {
        timeout: 80000, windowsHide: true, stdio: 'pipe', encoding: 'utf8',
      })
      assert.match(out, /Private draft session checks passed/)
    })
  })
}

async function exercise() {
  const dom = new JSDOM('<!doctype html><body></body>', {
    url: 'http://127.0.0.1:3010/orders/new', pretendToBeVisual: true,
  })
  for (const key of ['window', 'document', 'Node', 'HTMLElement', 'HTMLButtonElement', 'MutationObserver',
    'Event', 'CustomEvent', 'getComputedStyle'] as const) {
    Object.defineProperty(globalThis, key, { configurable: true, value: dom.window[key] })
  }
  const { act, render, fireEvent } = await import('@testing-library/react/pure')
  const router = { replace: mock.fn() }
  const nav = require.resolve('next/navigation')
  require.cache[nav] = { id: nav, filename: nav, loaded: true, exports: { useRouter: () => router } } as NodeModule
  // The browser run uses real PDF.js. This child controls the page count and rendering failures.
  const engine = require.resolve('@/components/designer/preview/pdf-engine')
  let brokenPage = 0
  const file = {
    numPages: 3, getPage: async (n: number) => {
      if (n === brokenPage) throw Error('Fictional page unavailable')
      return { getViewport: () => ({ width: 7, height: 5 }), render: () => ({ promise: Promise.resolve(), cancel() {} }) }
    },
  }
  require.cache[engine] = { id: engine, filename: engine, loaded: true,
    exports: { openProof: () => ({ promise: Promise.resolve(file), destroy() {} }) } } as NodeModule
  const { PrivateDraftSession, useDraftSession } = await import('@/components/orders/private-draft-session')
  const { OrderProvider, useOrderWorkflow } = await import('@/components/orders/OrderProvider')
  const { ReviewApprovalStep } = await import('@/components/orders/steps/ReviewApprovalStep')
  const { reviewEnded } = await import('@/lib/reconciliation/access-signal')
  const alice = { user: { id: randomUUID() }, access_token: 'fictional' }
  const bob = { user: { id: randomUUID() }, access_token: 'other' }
  let current = alice
  let notify!: (event: string, session: typeof alice | null) => void
  let session!: ReturnType<typeof useDraftSession>
  let workflow!: ReturnType<typeof useOrderWorkflow>
  let deferCheck = false
  let finishCheck!: () => void
  const auth = {
    onAuthStateChange(fn: typeof notify) {
      notify = fn
      return { data: { subscription: { unsubscribe() {} } } }
    },
    async getUser() {
      const user = current.user
      if (deferCheck) await new Promise<void>(resolve => { finishCheck = resolve })
      return { data: { user } }
    },
    getSession: async () => ({ data: { session: current } }),
  }
  mock.method(client, 'createClient', () => ({ auth }))
  let contactCard = senderSelection(alice.user.id, randomUUID())
  let delaySender = false
  const validation = { orderId: randomUUID(), validatedAt: new Date(), validationMode: 'skipped_dev' as const,
    totalRecords: 1, deliverableRecords: 1, undeliverableRecords: 0, validationReport: [] }
  const listData = { useMailingData: true, dataSource: 'manual_entry' as const, manualRecords: [{
    first_name: 'Test', last_name: 'Example', address_line_1: '100 Example Way',
    city: 'Boston', state: 'MA', zip_code: '02108',
  }] }
  const pending: Array<{ path: string; body?: string; signal: AbortSignal; finish: (response: Response) => void }> = []
  // Deliberately resolve canceled requests to simulate late network completions.
  mock.method(globalThis, 'fetch', (path: string, options: {
    method?: string; body?: string; signal: AbortSignal; headers: Headers; redirect?: string
  }) => {
    if (path === '/api/accuzip/results/' + validation.orderId) {
      assert.equal(options.headers.get('authorization'), 'Bearer fictional')
      assert.equal(options.headers.get('X-YLS-Viewer'), alice.user.id)
      assert.equal(options.method, 'POST')
      assert.deepEqual(JSON.parse(options.body!).selection.listData.records, listData.manualRecords)
      return Promise.resolve(Response.json({
        jobId: validation.orderId, validatedAt: validation.validatedAt.toISOString(), validationMode: 'skipped_dev',
        totalRecords: 1, deliverableRecords: 1, undeliverableRecords: 0, status: 'completed', reused: false,
      }, { headers: { 'X-YLS-Viewer': 'matched' } }))
    }
    if (path === '/api/contact-cards') {
      assert.equal(options.headers.get('authorization'), 'Bearer fictional')
      if (delaySender) return new Promise<Response>(finish => pending.push({ path, signal: options.signal, finish }))
      return Promise.resolve(Response.json([senderRow(contactCard.contactCardData)]))
    }
    if (options.method === 'POST' || path === '/api/orders/upload-list') {
      assert.equal(options.headers.get('authorization'), 'Bearer fictional')
      assert.equal(options.redirect, 'error')
      if (path === '/api/design/preview' || path === '/api/orders/proof' || path === '/api/orders/upload-list' ||
          path === '/api/designer/recipients' || path === '/api/orders/proof/approve' || path === '/api/orders/drafts') {
        assert.equal(options.headers.get('X-YLS-Viewer'), alice.user.id)
      }
    }
    return new Promise<Response>(finish => pending.push({ path, body: options.body, signal: options.signal, finish }))
  })
  const id = randomUUID()
  const proofUrl = '/api/orders/proof?id=' + id
  const proof = (url = proofUrl, proofId: string = id, time = Date.now()) => Response.json({
    proofId, proofUrl: url, generatedAt: new Date(time).toISOString(), pricing: {
      quoteRevision: 'sample', recordCount: 1, basePrice: 1, addOnServices: [],
      postageCharges: 0, shippingCharges: 0, taxAmount: 0, totalPrice: 1, pricePerPiece: 1,
    },
  })
  function Review() {
    session = useDraftSession()
    workflow = useOrderWorkflow()
    if (workflow.orderState.step !== 5 || !workflow.senders.matches) return null
    return el(ReviewApprovalStep, { orderState: workflow.orderState } as Parameters<typeof ReviewApprovalStep>[0])
  }
  async function mount(orderId?: string) {
    current = alice
    contactCard = senderSelection(alice.user.id, randomUUID())
    const screen = render(el(PrivateDraftSession, { children: el(OrderProvider, {
      initialState: { orderId, step: 5, contactCard, listData, accuzipValidation: validation },
      children: () => el(Review),
    }) }))
    await act(async () => {})
    return screen
  }
  const reply = async (path: string, response: Response, matched = true) => act(async () => {
    if (matched && ['/api/orders/proof/approve','/api/designer/recipients','/api/orders/proof','/api/design/preview'].includes(path)) {
      response.headers.set('X-YLS-Viewer', 'matched')
    }
    const next = pending.shift()
    assert.equal(next?.path, path)
    next!.finish(response)
  })
  const closed = () => {
    assert.ok(!document.body.classList.contains('!invisible'))
    assert.match(document.body.textContent ?? '', /This draft is closed/)
    assert.doesNotMatch(document.body.textContent ?? '', /Fictional|Proof Ready|Download|Approval/)
    assert.equal(document.querySelector('canvas,a[download],iframe'), null)
  }
  let view = await mount()
  await reply('/api/orders/proof', proof())
  const designer = session.request('/api/design/preview', { method: 'POST', headers: { 'X-YLS-Viewer': bob.user.id } })
  await act(async () => {})
  await reply('/api/design/preview', Response.json({ ok: true }))
  assert.equal((await designer).status, 200)
  const endpoint = '/api/designer/recipients'
  for (const path of [endpoint, endpoint + '?kind=lists', endpoint + '/other']) {
    await assert.rejects(session.request(path), /Unexpected draft/)
    if (path !== endpoint) await assert.rejects(session.request(path, { method: 'POST' }), /Unexpected draft/)
  }
  const lookup = session.request(endpoint, { method: 'POST', headers: { 'X-YLS-Viewer': bob.user.id } })
  await act(async () => {})
  await reply(endpoint, Response.json({ lists: [] }))
  assert.equal((await lookup).status, 200)
  const before = session
  act(() => notify('TOKEN_REFRESHED', alice))
  deferCheck = true
  act(() => { window.dispatchEvent(new Event('focus')) })
  assert.ok(document.body.classList.contains('!invisible'))
  await act(async () => finishCheck())
  deferCheck = false
  assert.ok(!document.body.classList.contains('!invisible'))
  assert.equal(session, before)
  assert.equal(view.getByRole('link', { name: 'Download' }).getAttribute('href'), proofUrl)
  await act(async () => { fireEvent.click(view.getByRole('button', { name: 'View' })) })
  assert.equal(pending[0].path, proofUrl)
  assert.ok(view.getByText('Loading proof…'))
  act(() => notify('SIGNED_OUT', null))
  assert.ok(pending[0].signal.aborted)
  closed()
  await reply(proofUrl, new Response('late bytes', { headers: { 'Content-Type': 'application/pdf' } }))
  act(() => notify('SIGNED_IN', bob))
  closed()
  view.unmount()

  // A silent switch can occur before reply headers or while decoding the body.
  for (const phase of ['no-viewer', 'headers', 'body']) {
    view = await mount()
    const incoming = proof()
    if (phase === 'headers') current = bob
    if (phase === 'body') {
      const read = incoming.json.bind(incoming)
      incoming.json = async () => {
        const data = await read()
        current = bob
        return data
      }
    }
    await reply('/api/orders/proof', incoming, phase !== 'no-viewer')
    closed()
    assert.equal(pending.length, 0)
    view.unmount()
  }

  // A list selected in this editor must not use a later login's cookies.
  for (const method of ['GET', 'POST']) {
    view = await mount()
    await reply('/api/orders/proof', proof())
    const path = '/api/orders/upload-list'
    const draftSession = session
    await assert.rejects(draftSession.request(path + '/unrelated'), /Unexpected draft/)
    const read = draftSession.request(path, { method })
    await act(async () => {})
    assert.equal(pending[0].path, path)
    act(() => notify('SIGNED_IN', bob))
    assert.ok(pending[0].signal.aborted)
    const blocked = assert.rejects(read, { name: 'AbortError' })
    await reply(path, Response.json({ lists: [] }))
    await blocked
    await assert.rejects(draftSession.request(path, { method }), { name: 'AbortError' })
    assert.equal(pending.length, 0)
    closed()
    view.unmount()
  }

  for (const action of ['switch', 'pagehide', 'restore', 'local', 'missed-event']) {
    view = await mount()
    assert.match(document.body.textContent ?? '', /Fictional Sender/)
    await act(async () => {
      if (action === 'switch') notify('SIGNED_IN', bob)
      else if (action === 'local') window.dispatchEvent(new Event(reviewEnded))
      else if (action === 'missed-event') {
        deferCheck = true
        current = bob
        document.dispatchEvent(new Event('visibilitychange'))
        assert.ok(document.body.classList.contains('!invisible'))
        finishCheck()
        deferCheck = false
      }
      else window.dispatchEvent(new dom.window.PageTransitionEvent(action === 'restore' ? 'pageshow' : 'pagehide',
        { persisted: true }))
    })
    assert.ok(session.signal.aborted && pending[0].signal.aborted)
    closed()
    await reply('/api/orders/proof', proof())
    closed()
    view.unmount()
  }

  view = await mount()
  await reply('/api/orders/proof', new Response(null, { status: 401 }))
  closed()
  view.unmount()

  view = await mount()
  await reply('/api/orders/proof', proof('https://example.invalid/proof'))
  assert.equal(view.queryByRole('link', { name: 'Download' }), null)
  await act(async () => { void workflow.saveDraft(); void workflow.saveDraft() })
  assert.equal(pending.length, 1)
  act(() => notify('SIGNED_OUT', null))
  assert.ok(pending[0].signal.aborted)
  await reply('/api/orders/drafts', Response.json({ orderId: randomUUID(), updatedAt: new Date().toISOString() }))
  assert.equal(pending.length, 0)
  assert.equal(window.location.search, '')
  closed()
  view.unmount()

  view = await mount()
  current = bob
  await act(async () => { await assert.rejects(session.request('/api/design/save', { method: 'POST' })) })
  closed()
  assert.equal(pending.length, 1)
  await reply('/api/orders/proof', proof())
  view.unmount()

  const draftId = randomUUID()
  const draftPath = '/api/orders/drafts/' + draftId
  const post = '/api/orders/proof'
  const confirmation = post + '/approve'
  const accepted = { approvalId: randomUUID(), approvedAt: new Date().toISOString() }
  const checkConfirmation = async (link: string, response = Response.json(accepted)) => {
    assert.equal(workflow.validateCurrentStep().canProceed, false)
    assert.deepEqual(JSON.parse(pending[0].body!), {
      orderId: draftId, previewId: link.split('=')[1], quoteRevision: 'sample', totalPrice: 1,
      pages: [1,2,3], pdfHash: createHash('sha256').update('fictional').digest('hex'),
      designLocked: true, termsAccepted: true,
    })
    await reply(confirmation, response)
  }
  const draft = (revision: number) => Response.json({
    updatedAt: new Date(Date.UTC(2026, 0, revision)).toISOString(),
    orderState: {
      step: 5, isDraft: true, listData,
      columnMapping: { mappedFields: Object.fromEntries(['first_name','last_name','address_line_1','city','state','zip_code'].map(k => [k,k])) },
      accuzipValidation: validation,
      contactCard: senderSelection(alice.user.id, contactCard.contactCardId, 'Revision ' + revision),
      design: { designId: 'design-' + revision, designJson: { formatId: 'postcard_4x6', orientation: 'landscape',
        pages: { front: [{ id: 'front', type: 'text', content: 'Fictional sample' }], back: [] } } },
      mailingOptions: { serviceLevel: 'full_service', includePostage: true, mailPieceFormat: 'postcard_4x6',
        postageType: 'first_class_forever', paperStock: 'standard_14pt', finish: 'matte',
        shippingAddress: { address_line_1: '100 EXAMPLE WAY', city: 'BOSTON', state: 'MA', zip_code: '02108' } },
      campaignOptions: { isSplitCampaign: false, isRepeating: false },
      approval: { designLocked: true, termsAccepted: true }, payment: { status: 'authorized' },
    },
  })
  const click = async (name: string) => act(async () => { fireEvent.click(view.getByRole('button', { name })) })
  const select = async (i: number) => act(async () => { fireEvent.click(view.getAllByRole('checkbox')[i]) })
  const blocked = () => {
    assert.equal(workflow.validateCurrentStep().canProceed, false)
    for (const box of view.getAllByRole('checkbox')) {
      assert.ok(box.hasAttribute('disabled'))
      assert.equal(box.getAttribute('aria-checked'), 'false')
    }
  }
  const issue = async (revision: number) => {
    contactCard = senderSelection(alice.user.id, contactCard.contactCardId, 'Revision ' + revision)
    await click('Retry preview')
    await reply(draftPath, draft(revision))
    const body = JSON.parse(pending[0].body!).orderState
    assert.equal(body.orderId, draftId)
    assert.equal(body.design.designId, 'design-' + revision)
    assert.equal(body.approval, undefined)
    assert.equal(body.payment, undefined)
    const nextId = randomUUID()
    const link = post + '?id=' + nextId
    await reply(post, proof(link, nextId))
    blocked()
    return link
  }
  const pdf = () => new Response('fictional', { headers: { 'Content-Type': 'application/pdf' } })
  const open = async (link: string, revision: number) => {
    await click('View')
    await reply(link, pdf())
    assert.equal(document.querySelector('canvas'), null)
    await reply(draftPath, draft(revision))
    // Browser hashing completes on a separate task before the first page renders.
    if (view.queryByRole('link', { name: 'Download' })) {
      await view.findByRole('img', { name: 'Proof page 1' }, { timeout: 4000 })
    }
    blocked()
  }
  view = await mount(draftId)
  await reply(post, new Response('{"proofId":'))
  blocked()
  await click('Retry preview')
  await reply(draftPath, new Response(null, { status: 404 }))
  blocked()
  assert.equal(pending.length, 0)
  // The browser can replay an interrupted read. Reject the old page before display.
  await open(await issue(1), 2)
  assert.equal(document.querySelector('canvas,a[download]'), null)
  const second = await issue(2)
  await open(second, 2)
  await click('Next')
  blocked()
  await click('Next')
  await click('Close proof')
  await click('View')
  await reply(draftPath, draft(2))
  blocked()
  await reply(second, new Response(null, { status: 404 }))
  blocked()
  assert.equal(view.queryByRole('link', { name: 'Download' }), null)
  contactCard = senderSelection(alice.user.id, contactCard.contactCardId, 'Revision 3')
  await click('Retry preview')
  await reply(draftPath, draft(3))
  await reply(post, proof(second, second.split('=')[1]))
  blocked()
  assert.equal(!!view.queryByRole('link', { name: 'Download' }), false, 'Do not accept a reused PDF after a sender recheck')
  const third = await issue(3)
  brokenPage = 2
  await open(third, 3)
  await click('Next')
  blocked()
  brokenPage = 0
  await open(await issue(4), 4)
  await click('Next')
  await click('Next')
  await reply(draftPath, draft(4))
  await select(0)
  await select(1)
  await reply(draftPath, draft(5))
  blocked()
  // Local boxes alone cannot approve a rejected, interrupted or malformed response.
  for (const refused of [new Response(null, { status: 409 }), new Response('{"approvalId":'), Response.json({})]) {
    const sample = await issue(5)
    await open(sample, 5)
    await click('Next')
    await click('Next')
    await reply(draftPath, draft(5))
    await select(1)
    await select(0)
    await reply(draftPath, draft(5))
    await checkConfirmation(sample, refused)
    blocked()
    assert.equal(document.querySelector('canvas,a[download]'), null)
  }
  // A receipt received while a fresh sender check is outstanding cannot
  // reactivate an approval, even when the card later proves unchanged.
  const priorCheck = await issue(5)
  await open(priorCheck, 5)
  await click('Next')
  await click('Next')
  await reply(draftPath, draft(5))
  await select(0)
  await select(1)
  await reply(draftPath, draft(5))
  delaySender = true
  await act(async () => { window.dispatchEvent(new Event('focus')) })
  assert.equal(workflow.senders.verified(), false)
  await checkConfirmation(priorCheck)
  delaySender = false
  await reply('/api/contact-cards', Response.json([senderRow(contactCard.contactCardData)]))
  blocked()
  assert.equal(workflow.orderState.approval?.approvalId, undefined)
  assert.equal(pending.length, 0)

  const fourthRetry = await issue(5)
  await open(fourthRetry, 5)
  await click('Next')
  await click('Next')
  await reply(draftPath, draft(5))
  await select(0)
  await select(1)
  await reply(draftPath, draft(5))
  await act(async () => { window.dispatchEvent(new Event('focus')) })
  assert.ok(workflow.senders.verified())
  await checkConfirmation(fourthRetry)
  assert.equal(workflow.orderState.approval?.approvalId, accepted.approvalId)
  assert.equal(workflow.validateCurrentStep().canProceed, true)
  await act(async () => { void workflow.saveDraft() })
  assert.equal(workflow.validateCurrentStep().canProceed, false, 'A pending save must stop Continue')
  await reply('/api/orders/drafts', new Response(null, { status: 409 }))
  blocked()
  assert.equal(document.querySelector('canvas,a[download]'), null)
  assert.deepEqual(pending.map(request => request.path.split('?')[0]), [])
  await click('Retry preview')
  assert.equal(pending.length, 0)
  view.unmount()

  view = await mount(draftId)
  await reply(post, new Response(null, { status: 503 }))
  const fifth = await issue(5)
  await open(fifth, 5)
  await click('Next')
  await click('Next')
  await reply(draftPath, draft(5))
  await select(0)
  await select(1)
  await reply(draftPath, draft(5))
  await checkConfirmation(fifth)
  assert.equal(workflow.validateCurrentStep().canProceed, true)
  const previewEnd = workflow.orderState.pricing!.previewExpiresAt!
  const clock = mock.method(Date, 'now', () => previewEnd)
  assert.equal(workflow.validateCurrentStep().canProceed, false)
  clock.mock.restore()
  // No mounted card service in this test. Step changes must not write over the approved version.
  await act(async () => workflow.nextStep())
  assert.equal(workflow.orderState.step, 6)
  await act(async () => { workflow.updateOrderState({ payment: undefined }) })
  let verified = false
  await act(async () => { void workflow.verifyReviewDraft(session.signal).then(() => { verified = true }) })
  await reply(draftPath, draft(5))
  assert.ok(verified)
  assert.equal(pending.length, 0)

  // Return to the mailing step. Remounting Review must await the version that
  // includes the latest edits, even when the child effect runs before autosave.
  await act(async () => workflow.goToStep(4))
  assert.equal(workflow.orderState.pricing, undefined)
  const earlierApproval = workflow.orderState.approval
  assert.equal(earlierApproval, undefined)
  await act(async () => workflow.goToStep(5))
  assert.equal(workflow.orderState.step, 4)
  const request = JSON.parse(pending[0].body!)
  await reply('/api/orders/calculate-pricing', Response.json({
    ...calculatePricing(request.mailingOptions, request.recordCount), requestId: request.requestId,
    selection: { ...request.mailingOptions, orientation: request.orientation },
  }))
  assert.equal(workflow.orderState.pricing, undefined, 'An estimate cannot stand in for a quote')
  await act(async () => workflow.nextStep())
  assert.deepEqual(pending.map(request => request.path), ['/api/orders/drafts'])
  const saveBody = JSON.parse(pending[0].body!)
  assert.equal(saveBody.expectedUpdate, (await draft(5).json()).updatedAt)
  assert.equal(saveBody.orderState.approval, undefined)
  assert.equal(saveBody.orderState.payment, undefined)
  assert.equal(saveBody.orderState.pricing, undefined)
  assert.equal(saveBody.orderState.estimate, undefined)
  const updatedAt = (await draft(6).json()).updatedAt
  await reply('/api/orders/drafts', Response.json({ orderId: draftId, updatedAt }))
  assert.deepEqual(pending.map(request => request.path), [post])
  const previewRequest = JSON.parse(pending[0].body!).orderState
  assert.equal(previewRequest.orderId, draftId)
  assert.equal(previewRequest.approval, undefined)
  await reply(post, proof())
  blocked()
  assert.ok(view.getByRole('link', { name: 'Download' }))
  contactCard = senderSelection(alice.user.id, contactCard.contactCardId, 'Changed in another tab')
  await act(async () => { window.dispatchEvent(new Event('focus')) })
  assert.equal(view.queryByRole('link', { name: 'Download' }), null)
  assert.equal(view.queryByRole('button', { name: 'View' }), null)
  assert.equal(workflow.validateCurrentStep().canProceed, false)
  await act(async () => workflow.goToStep(6))
  assert.equal(workflow.orderState.step, 5)
  assert.equal(pending.length, 0)
  view.unmount()

  view = await mount(draftId)
  await reply(post, new Response(null, { status: 503 }))
  const sixth = await issue(6)
  await open(sixth, 6)
  await click('Next')
  await click('Next')
  await reply(draftPath, draft(6))
  await select(0)
  await select(1)
  await reply(draftPath, draft(6))
  await click('Close proof')
  await click('View')
  await checkConfirmation(sixth)
  assert.equal(workflow.orderState.approval?.approvalId, undefined, 'Late receipt after reopening must be ignored')
  await reply(sixth, new Response(null, { status: 503 }))
  blocked()
  await act(async () => { void workflow.saveDraft() })
  await reply('/api/orders/drafts', new Response(null, { status: 409 }))
  await click('Retry preview')
  assert.equal(pending.length, 0)
  blocked()
  view.unmount()

  const artwork = 'Check every image and QR code on both sides. Replace missing artwork before viewing the proof.'
  const textErrors = [
    'Text does not fit. Widen or deepen its box, shorten the text or reduce the font size.',
    'Check the personalization fields and preview the design with the intended recipient.',
    'Property Address needs a verified property field. Check the address source before using this design.',
  ]
  for (const error of [artwork, ...textErrors, 'internal detail']) {
    view = await mount(draftId)
    await reply(post, Response.json({ error, info: 'internal detail' }, { status: 400 }))
    blocked()
    assert.equal(workflow.orderState.approval, undefined)
    assert.equal(workflow.orderState.pricing, undefined)
    assert.equal(view.queryByRole('button', { name: 'View' }), null)
    assert.doesNotMatch(document.body.textContent ?? '', /internal detail/)
    if (error === artwork || textErrors.includes(error)) {
      assert.ok(view.getByText(error))
      assert.equal(view.queryByRole('button', { name: 'Retry preview' }), null)
    } else assert.ok(view.getByRole('button', { name: 'Retry preview' }))
    view.unmount()
  }

  view = await mount(draftId)
  await reply(post, proof(proofUrl, id, Date.now() - 1800000))
  blocked()
  await click('Retry preview')
  act(() => notify('SIGNED_IN', bob))
  await reply(draftPath, draft(6))
  closed()
  assert.equal(pending.length, 0)
  view.unmount()
  deferCheck = true
  view = await mount()
  act(() => notify('SIGNED_OUT', null))
  await act(async () => finishCheck())
  closed()
  assert.equal(pending.length, 0)
  view.unmount()
  dom.window.close()
  console.log('Private draft session checks passed')
}
