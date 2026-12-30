// Child process only. Install every transport boundary before importing checkout.
import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { mock } from 'node:test'
import type { OrderState } from '@/types/orders'
import { senderRow, senderSelection } from './sender-card.fixture'

function replace(name: string, exports: object) {
  const id = require.resolve(name)
  require.cache[id] = { id, filename: id, exports, loaded: true } as NodeModule
}

const owner = { user: { id: randomUUID() }, access_token: 'fictional-owner' }
const other = { user: { id: randomUUID() }, access_token: 'fictional-other' }
const card = senderSelection(owner.user.id, randomUUID())
const quoteRevision = 'a'.repeat(64)
const previewId = randomUUID()
const fields = ['first_name', 'last_name', 'address_line_1', 'city', 'state', 'zip_code']
const method = { id: 'pm_fictional', brand: 'visa', last4: '1234', expMonth: 12, expYear: 2035, isDefault: true }
const paymentIntentId = 'pi_fictional'
const initial = {
  step: 6, isDraft: true, orderId: randomUUID(), contactCard: card,
  listData: { useMailingData: true, dataSource: 'mlm_select', selectedListId: randomUUID(), totalRecords: 2 },
  columnMapping: { sourceColumns: fields, previewData: [], requiredFields: fields, optionalFields: [],
    mappedFields: Object.fromEntries(fields.map(field => [field, field])), isComplete: true, recordCount: 2 },
  addressValidation: { orderId: randomUUID(), validatedAt: new Date(), validationMode: 'skipped_dev',
    totalRecords: 2, deliverableRecords: 2, undeliverableRecords: 0, validationReport: [] },
  design: { designId: randomUUID(), designJson: { formatId: 'postcard_4x6', orientation: 'landscape',
    pages: { front: [{ id: 'sample', type: 'text', content: 'Fictional campaign' }], back: [] } },
    variablesUsed: [], isCustomDesign: true },
  campaignOptions: { isSplitCampaign: false, isRepeating: false },
  pricing: { quoteRevision, previewId, previewExpiresAt: Date.now() + 1_800_000, recordCount: 2,
    basePrice: 1, postageCharges: 1.5, totalPrice: 2.5, pricePerPiece: 1.25, shippingCharges: 0, taxAmount: 0, addOnServices: [] },
  approval: { quoteRevision, previewId, approvalId: randomUUID(), approvedBy: owner.user.id, approvedAt: new Date(),
    designLocked: true, termsAccepted: true },
  mailingOptions: { serviceLevel: 'full_service', includePostage: true, postageType: 'first_class_forever',
    mailPieceFormat: 'postcard_4x6', paperStock: 'standard_14pt', finish: 'matte', shippingAddress: card.contactCardData.address },
} satisfies Partial<OrderState>

const senders = '/api/contact-cards'
const methods = '/api/payments/methods'
const intent = '/api/payments/intent'
const setup = '/api/payments/setup-intent'
const authorize = '/api/payments/authorize'
const submit = '/api/orders/submit'
const lookup = '/api/orders/drafts/' + initial.orderId
const submittedId = randomUUID()

async function run() {
  const problems: string[] = []
  const blocked = () => { problems.push('unexpected transport'); throw Error('Unexpected external operation') }
  globalThis.fetch = blocked
  process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY = 'pk_test_fictional'
  const loaders: string[] = []
  let handleChallenge: (input: { clientSecret: string }) => Promise<unknown> = blocked
  let saveCard: () => Promise<unknown> = blocked
  let switchAfterRead = false
  const loader = { loadStripe: async (key: string) => {
    if (key !== 'pk_test_fictional') return blocked()
    loaders.push('load')
    return { handleNextAction: (args: { clientSecret: string }) => handleChallenge(args), confirmSetup: blocked }
  } }
  replace('@stripe/stripe-js', loader)
  replace('@stripe/stripe-js/pure', loader)
  replace('@stripe/react-stripe-js', {
    useElements: () => ({}), useStripe: () => ({ confirmSetup: () => saveCard() }),
    Elements: ({ children }: { children: React.ReactNode }) => children,
    PaymentElement: () => null,
  })
  replace('stripe', { default: blocked })
  replace('@supabase/supabase-js', { createClient: blocked })
  replace('@/utils/supabase/server', { createClient: blocked, createServerClient: blocked })
  replace('@/utils/supabase/service', { createClient: blocked, createServiceClient: blocked })
  let user = owner
  let notify!: (event: string, account: typeof owner) => void
  const auth = {
    getUser: async () => ({ data: { user: user.user } }),
    getSession: async () => {
      const session = user
      if (switchAfterRead) {
        switchAfterRead = false
        user = other
      }
      return { data:{ session } }
    },
    onAuthStateChange(callback: typeof notify) {
      notify = callback
      return { data: { subscription: { unsubscribe() {} } } }
    },
  }
  replace('@/utils/supabase/client', { createClient: () => ({ auth }) })
  const navigations: string[] = []
  const router = { replace: (path: string) => navigations.push(path), push: blocked }
  replace('next/navigation', { useRouter: () => router })
  const notices: string[] = []
  const toast = ({ title }: { title: string }) => { notices.push(title) }
  replace('@/components/ui/use-toast', { useToast: () => ({ toast }) })

  const { JSDOM } = await import('jsdom')
  const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://localhost/orders/new', pretendToBeVisual: true })
  for (const key of ['window', 'document', 'Node', 'NodeFilter', 'HTMLElement', 'HTMLInputElement', 'HTMLButtonElement',
    'HTMLFormElement', 'MutationObserver', 'Event', 'CustomEvent', 'getComputedStyle', 'requestAnimationFrame',
    'cancelAnimationFrame'] as const) {
    Object.defineProperty(globalThis, key, { configurable: true, value: dom.window[key] })
  }
  Object.defineProperty(globalThis, 'ResizeObserver', { value: class { observe() {} unobserve() {} disconnect() {} } })
  Object.assign(dom.window, { fetch: blocked, XMLHttpRequest: blocked, WebSocket: blocked })
  const { createElement: el } = await import('react')
  const { render, act, fireEvent, waitFor } = await import('@testing-library/react/pure')
  const { PrivateDraftSession, useDraftSession } = await import('@/components/orders/private-draft-session')
  const { OrderProvider, useOrderWorkflow } = await import('@/components/orders/OrderProvider')
  const { PaymentStep } = await import('@/components/orders/steps/PaymentStep')
  const { DraftLoader, useDraftVisit } = await import('@/components/orders/draft-visit')
  const { canApprove, hasMappedRecipients, hasMailingSelection, hasValidation, hasSavedArtwork } = await import('@/lib/orders/wizard-state')
  let workflow!: ReturnType<typeof useOrderWorkflow>
  let session!: ReturnType<typeof useDraftSession>
  function Checkout() {
    workflow = useOrderWorkflow()
    session = useDraftSession()
    // Match the order page. A failed recheck normally unmounts the current step.
    if (workflow.orderState.step !== 6 ||
        (workflow.orderState.isDraft && !workflow.senders.matches && !workflow.paymentLocked)) return null
    return el(PaymentStep, {
      orderState: workflow.orderState, validation: workflow.validateCurrentStep(), onUpdateState: workflow.updateOrderState,
      onNext: workflow.nextStep, onBack: workflow.previousStep, onSaveDraft: () => { void workflow.saveDraft() },
    })
  }
  assert.equal(loaders.length, 0, 'Importing checkout must not load Stripe.js')
  type Scenario = {
    suspend?: string; lost?: boolean; mismatch?: boolean; expiry?: boolean; switchDraft?: 'before-render' | 'after-render'
    challenge?: 'valid' | 'wrong-intent' | 'wrong-reference' | 'wrong-card' | 'no-card' | 'expanded'
    refresh?: 'unavailable' | 'missing' | 'matched'
    silent?: 'save' | 'setup-reply' | 'challenge' | 'challenge-reply' | 'intent' | 'viewer'
      | 'methods-body' | 'setup-body' | 'intent-body' | 'authorize-body' | 'submit-body'
    recheck?: 'failed' | 'changed' | 'unchanged' | 'confirm' | 'card'
  }
  async function exercise({ suspend, lost, mismatch, challenge, recheck, expiry, switchDraft, silent, refresh }: Scenario) {
    notices.length = 0
    user = owner
    navigations.length = 0
    const calls: string[] = []
    const sent: Array<{ path: string; state: OrderState; paymentIntentId?: string; paymentMethodId?: string }> = []
    let pending: { signal: AbortSignal; finish: () => void } | undefined
    type SenderReply = 'ok' | 'failed' | 'changed' | 'pending'
    let senderReply: SenderReply = 'ok'
    let finishCheck: (() => void) | undefined
    const before = loaders.length
    const reference = paymentIntentId + '_secret_fictional'
    let challenges = 0, saved = 0
    const setupSwitch = !!refresh || silent === 'save' || silent === 'setup-reply' || silent === 'setup-body'
    saveCard = async () => {
      if (!refresh && silent !== 'setup-reply') return blocked()
      saved++
      if (!refresh) user = other
      return { setupIntent:{status:'succeeded', payment_method:'pm_saved'} }
    }
    handleChallenge = async input => {
      if (!challenge || input.clientSecret !== reference || session.signal.aborted) return blocked()
      challenges++
      if (silent === 'challenge-reply') user = other
      if (suspend === 'challenge') {
        await new Promise<void>(resolve => { pending = { signal: session.signal, finish: resolve } })
      }
      return { paymentIntent: {
        status: 'requires_capture', id: challenge === 'wrong-intent' ? 'pi_other' : paymentIntentId,
        payment_method: challenge === 'wrong-card' ? 'pm_other' : challenge === 'no-card' ? null :
          challenge === 'expanded' ? { id:method.id } : method.id,
      } }
    }
    globalThis.fetch = async (target, init) => {
      const path = String(target)
      const headers = new Headers(init?.headers)
      const verb = [senders, methods, lookup].includes(path) ? 'GET' : 'POST'
      calls.push(path)
      if (headers.get('authorization') !== 'Bearer ' + owner.access_token || init?.cache !== 'no-store' ||
          init.mode !== 'same-origin' || init.redirect !== 'error' || !init.signal || init.signal.aborted ||
          (init.method ?? 'GET') !== verb) problems.push(path)
      if ([methods, setup, intent, authorize, submit].includes(path) &&
          headers.get('X-YLS-Viewer') !== owner.user.id) problems.push('owner mismatch')
      if ([intent, authorize, submit].includes(path)) {
        const body = JSON.parse(String(init?.body))
        sent.push({ path, state: body.orderState, paymentIntentId: body.paymentIntentId, paymentMethodId: body.paymentMethodId })
      }
      if (suspend === path) {
        // Deliberately release a reply even after abort to exercise the late-response checks.
        await new Promise<void>(resolve => { pending = { signal: init!.signal!, finish: resolve } })
      }
      const matched = (data: unknown) => {
        const response = Response.json(data, {
          headers: silent === 'viewer' && path === intent ? {} : { 'X-YLS-Viewer':'matched' },
        })
        // The login event can trail the last response bytes.
        if (silent === (path === setup ? 'setup' : path.split('/').at(-1)) + '-body') {
          const read = response.json.bind(response)
          response.json = async () => { const value = await read(); user = other; return value }
        }
        return response
      }
      switch (path) {
        case senders: {
          if (senderReply === 'pending') await new Promise<void>(resolve => { finishCheck = resolve })
          if (senderReply === 'failed') return Response.json({}, { status: 503 })
          const changed = senderSelection(owner.user.id, card.contactCardId, 'Changed')
          return Response.json([senderRow((senderReply === 'changed' ? changed : card).contactCardData)])
        }
        case methods:
          if (saved && refresh === 'unavailable') return Response.json({}, { status:409 })
          if (saved && refresh === 'matched') return matched([method,{ ...method, id:'pm_saved', last4:'5678', isDefault:false }])
          return matched([method])
        case setup: return matched({ clientSecret: 'fictional-setup' })
        case intent:
          if (silent === 'intent') user = other
          return matched({ paymentIntentId, pricing: initial.pricing, amount: initial.pricing.totalPrice })
        case authorize:
          if (silent === 'challenge') switchAfterRead = true
          return matched(challenge ? { status: 'requires_action',
            clientSecret: challenge === 'wrong-reference' ? 'pi_other_secret_fictional' : reference,
          } : { status: 'succeeded', paymentIntentId: mismatch ? 'pi_other' : paymentIntentId })
        case submit:
          if (lost) throw Error('Fictional submission receipt lost')
          return matched({ orderId: submittedId })
        case lookup: return Response.json(expiry || recheck === 'changed'
          ? { orderState: initial, updatedAt: new Date().toISOString() }
          : { submittedOrderId: submittedId })
        default: return blocked()
      }
    }
    const ends = Date.now() + 300_000
    const initialState = expiry ? {
      ...initial, addressValidation: { ...initial.addressValidation, validatedAt: new Date(ends - 86400000) },
    } : initial
    function Visit({ query }: { query: string }) {
      const target = useDraftVisit(query)
      return el(PrivateDraftSession, {
        key: target.open.sequence,
        children: el(OrderProvider, { initialState, currentVisit: target.current, children: () =>
          el(DraftLoader, { target, children: el(Checkout) }) }),
      })
    }
    const view = render(el(Visit, { query: '' }))
    if (silent === 'methods-body') {
      await waitFor(() => assert.ok(view.getByText('This draft is closed')))
      assert.doesNotMatch(document.body.textContent ?? '', /1234|Authorize|Payment Method/)
      assert.deepEqual(calls.filter(path => path !== senders), [methods])
      assert.deepEqual(navigations, [])
      view.unmount()
      return
    }
    await waitFor(() => {
      assert.ok(workflow.senders.verified())
      assert.match(document.body.textContent ?? '', /ending in 1234/)
    })
    assert.equal(session.owner, owner.user.id)
    for (const check of [canApprove, hasMappedRecipients, hasMailingSelection, hasValidation, hasSavedArtwork]) {
      assert.ok(check(workflow.orderState), check.name)
    }
    assert.deepEqual(problems, [], 'All checkout requests must carry the current draft owner and no-store')
    const paymentCalls = () => calls.filter(path => path !== senders)
    assert.ok(calls.includes(senders))
    assert.deepEqual(paymentCalls(), [methods])
    assert.equal(loaders.length, before, 'Viewing saved methods must not load Stripe.js')
    const click = async (name: RegExp) => act(async () => { fireEvent.click(view.getByRole('button', { name })) })
    const recheckSender = async (reply: SenderReply) => {
      const beforeRead = calls.length
      senderReply = reply
      await act(async () => { window.dispatchEvent(new Event('focus')) })
      assert.equal(calls[beforeRead], senders)
    }
    if (suspend === setup || recheck === 'card' || setupSwitch) {
      await click(/add new payment method/i)
    } else {
      await click(/authorize payment.*submit order/i)
      assert.deepEqual(paymentCalls(), [methods], 'Wait for explicit confirmation')
    }
    if (recheck === 'confirm' || recheck === 'card') {
      const button = view.getByRole('button', {
        name: recheck === 'confirm' ? /authorize \$2\.50 hold/i : /save card/i,
      }) as HTMLButtonElement
      assert.equal(button.disabled, false)
      await recheckSender('pending')
      assert.ok(workflow.senders.pending && finishCheck)
      assert.ok(button.isConnected && button.disabled, 'Pause the open dialog while checking the sender')
      await act(async () => { fireEvent.click(button) })
      await act(async () => { finishCheck!() })
      assert.ok(workflow.senders.verified())
      assert.ok(button.isConnected && !button.disabled)
      assert.deepEqual(paymentCalls(), recheck === 'card' ? [methods, setup] : [methods])
      assert.deepEqual(problems, [])
      view.unmount()
      return
    }
    if (setupSwitch) {
      if (silent === 'save') user = other
      if (silent !== 'setup-body') await click(/save card/i)
    } else if (suspend !== setup) {
      await click(/authorize \$2\.50 hold/i)
    }
    if (refresh) {
      assert.equal(saved, 1)
      assert.deepEqual(paymentCalls(), [methods,setup,methods])
      assert.equal(notices.includes('Card saved'), refresh === 'matched')
      const confirm = view.getByRole('button', { name:/authorize payment.*submit order/i }) as HTMLButtonElement
      assert.equal(confirm.disabled, refresh !== 'matched')
      if (refresh === 'matched') assert.match(document.body.textContent ?? '', /ending in 5678/)
      else {
        assert.ok(notices.some(label => /saved cards|load failed/i.test(label)))
        assert.ok(view.getByText(/before adding another card/i).closest('[role="alert"]'))
        assert.equal(view.queryByRole('button', { name:/add new payment method/i }), null)
        refresh = 'matched'
        await click(/check saved cards/i)
        assert.deepEqual(paymentCalls(), [methods, setup, methods, methods])
        assert.equal(saved, 1)
        assert.equal(notices.filter(label => label === 'Card saved').length, 1)
        assert.match(document.body.textContent ?? '', /ending in 5678/)
        assert.equal(confirm.disabled, false)
      }
      assert.deepEqual(navigations, [])
      assert.deepEqual(problems, [])
      view.unmount()
      return
    }
    if (silent) {
      await waitFor(() => assert.ok(view.getByText('This draft is closed')))
      assert.equal(session.signal.aborted, true)
      assert.equal(saved, Number(silent === 'setup-reply'))
      assert.equal(challenges, Number(silent === 'challenge-reply'))
      assert.deepEqual(navigations, [])
      assert.deepEqual(problems, [])
      assert.deepEqual(paymentCalls(), setupSwitch ? [methods,setup] :
        silent === 'submit-body' ? [methods,intent,authorize,submit] :
        challenge || silent === 'authorize-body' ? [methods,intent,authorize] : [methods,intent])
      assert.doesNotMatch(document.body.textContent ?? '', /1234|Authorize|Fictional|Payment Method/)
      view.unmount()
      return
    }

    const expected = suspend === setup ? [methods, setup] : [methods, intent, authorize, submit, ...(lost ? [lookup] : [])]
    if (switchDraft) {
      assert.ok(pending?.signal)
      const next = 'draftId=' + randomUUID()
      const move = async (query: string) => {
        window.history.replaceState(null, '', '/orders/new' + (query ? '?' + query : ''))
        await act(async () => view.rerender(el(Visit, { query })))
      }
      const beforeResume = paymentCalls()
      if (switchDraft === 'before-render') {
        window.history.replaceState(null, '', '/orders/new?' + next)
        await act(async () => { pending!.finish() })
        assert.deepEqual(paymentCalls(), beforeResume, 'do not advance during a route change')
        assert.deepEqual(navigations, [])
      }
      await move(next)
      if (switchDraft === 'after-render') {
        assert.match(view.getByRole('alert').textContent ?? '', /original payment attempt/)
        await act(async () => { pending!.finish() })
      }
      assert.doesNotMatch(document.body.textContent ?? '', /1234|Authorize|Fictional|Payment Method/)
      assert.deepEqual(paymentCalls(), beforeResume)
      assert.deepEqual(navigations, [])
      if (suspend === submit || suspend === lookup) {
        assert.ok(view.getByRole('button', { name: /Continue to selected draft/ }))
      }
      await move('')
      assert.deepEqual(paymentCalls(), beforeResume)
      assert.ok(workflow.paymentLocked)
      assert.equal(view.queryByRole('button', { name: /authorize payment.*submit order/i }), null)
      if (suspend === authorize || suspend === intent || suspend === 'challenge') {
        assert.ok(view.getByRole('button', { name: /check submission/i }))
        assert.deepEqual(beforeResume, suspend === intent ? [methods, intent] : [methods, intent, authorize])
        assert.ok(workflow.orderState.isDraft)
      } else {
        assert.deepEqual(beforeResume, [methods, intent, authorize, submit, ...(lost ? [lookup] : [])])
        assert.equal(workflow.orderState.isDraft, false)
        await click(/open submitted order/i)
        assert.deepEqual(navigations, ['/orders/' + submittedId])
      }
      assert.deepEqual(paymentCalls(), beforeResume)
      assert.deepEqual(problems, [])
      view.unmount()
      return
    }
    if (expiry) {
      assert.ok(pending?.signal)
      const clock = mock.method(Date, 'now', () => ends)
      try {
        await act(async () => { window.dispatchEvent(new window.Event('focus')) })
        assert.ok(!hasValidation(workflow.orderState))
        assert.ok(initialState.pricing.previewExpiresAt > Date.now(), 'Only the address check should expire')
        await act(async () => { pending!.finish() })
        assert.deepEqual(navigations, [])
        assert.ok(!view.queryByRole('button', { name: /authorize payment.*submit order/i }))
        if (suspend === intent) {
          assert.ok(!workflow.paymentLocked)
          assert.equal(workflow.orderState.step, 2)
          assert.equal(workflow.orderState.approval, undefined)
          assert.deepEqual(paymentCalls(), [methods, intent])
        } else {
          assert.ok(workflow.paymentLocked)
          await act(async () => { workflow.goToStep(2) })
          assert.equal(workflow.orderState.step, 6)
          assert.deepEqual(paymentCalls(), [methods, intent, authorize])
          assert.match(view.getByRole('alert').textContent!, /original authorization/)
          await click(/check submission/i)
          assert.deepEqual(paymentCalls(), [methods, intent, authorize, lookup])
          assert.ok(workflow.paymentLocked)
          assert.ok(view.getByRole('button', { name: /check submission/i }))
          assert.equal(workflow.orderState.payment, undefined)
        }
        assert.deepEqual(problems, [])
        assert.deepEqual(navigations, [])
      } finally {
        clock.mock.restore()
        view.unmount()
      }
      return
    }
    if (recheck) {
      assert.ok(pending?.signal, 'Expected suspension during authorization or card challenge')
      await recheckSender(recheck === 'unchanged' ? 'ok' : recheck)
      if (recheck === 'failed') {
        assert.ok(workflow.senders.error)
        await act(async () => { senderReply = 'ok'; workflow.senders.refresh() })
      }
      assert.equal(workflow.senders.verified(), recheck !== 'changed')
      const noNewPayment = () => {
        assert.ok(!view.queryByRole('button', { name: /authorize payment.*submit order/i }),
          'A ' + recheck + ' sender recheck exposed new authorization controls')
      }
      if (recheck !== 'unchanged') noNewPayment()
      await act(async () => { pending!.finish() })
      if (recheck !== 'unchanged') {
        const checkHold = () => {
          noNewPayment()
          assert.match(view.getByRole('alert').textContent ?? '', /original authorization|check my orders/i)
          assert.ok(view.getByRole('button', { name: /check submission/i }))
        }
        checkHold()
        assert.deepEqual(navigations, [])
        assert.deepEqual(paymentCalls(), [methods, intent, authorize])
        await click(/check submission/i)
        assert.deepEqual(paymentCalls(), [methods, intent, authorize, lookup])
        assert.deepEqual(navigations, recheck === 'failed' ? ['/orders/' + submittedId] : [])
        if (recheck === 'changed') checkHold()
      }
    }
    if (suspend && !recheck) {
      assert.ok(pending?.signal, 'Missing suspended request for ' + suspend)
      user = other
      act(() => notify('SIGNED_IN', user))
      assert.ok(session.signal.aborted)
      assert.ok(pending.signal.aborted)
      await act(async () => { pending!.finish() })
      const last = suspend === 'challenge' ? authorize : suspend
      assert.deepEqual(paymentCalls(), expected.slice(0, expected.indexOf(last) + 1))
      assert.deepEqual(navigations, [])
      assert.ok(view.getByText('This draft is closed'))
      assert.doesNotMatch(document.body.textContent ?? '', /1234|Authorize|Fictional|Payment Method/)
    } else if (mismatch || challenge === 'wrong-intent' || challenge === 'wrong-reference' ||
        challenge === 'wrong-card' || challenge === 'no-card') {
      assert.deepEqual(paymentCalls(), [methods, intent, authorize])
      assert.deepEqual(navigations, [])
      assert.equal(workflow.orderState.payment, undefined)
      assert.match(document.body.textContent ?? '', /original authorization|check my orders/i)
      assert.equal(view.queryByRole('button', { name: /authorize payment.*submit order/i }), null)
      assert.ok(workflow.orderState.isDraft)
    } else if (recheck !== 'failed' && recheck !== 'changed') {
      assert.deepEqual(paymentCalls(), expected)
      assert.deepEqual(navigations, ['/orders/' + submittedId])
      assert.equal(workflow.orderState.orderId, submittedId)
      assert.equal(workflow.orderState.isDraft, false)
      assert.equal(workflow.orderState.payment?.status, 'authorized')
    }
    const expectedChallenges = challenge && challenge !== 'wrong-reference' ? 1 : 0
    assert.equal(challenges, expectedChallenges)
    assert.equal(loaders.length, Math.max(expectedChallenges, before))
    assert.deepEqual(problems, [])
    for (const request of sent) {
      const { state, path } = request
      assert.equal(state.orderId, initial.orderId)
      assert.equal(state.approval?.approvedBy, owner.user.id)
      assert.equal(state.approval?.approvalId, initial.approval.approvalId)
      assert.equal(state.contactCard?.contactCardData.userId, owner.user.id)
      assert.deepEqual(state.pricing, initial.pricing)
      if (path === authorize) {
        assert.equal(request.paymentIntentId, paymentIntentId)
        assert.equal(request.paymentMethodId, method.id)
      }
      if (path === submit) {
        assert.equal(state.isDraft, false)
        assert.equal(state.payment?.status, 'authorized')
        assert.equal(state.payment?.amount, initial.pricing.totalPrice)
        assert.equal(state.payment?.paymentIntentId, paymentIntentId)
        assert.equal(state.payment?.paymentMethodId, method.id)
      }
    }
    view.unmount()
  }
  await exercise({})
  await exercise({ lost: true })
  await exercise({ mismatch: true })
  for (const suspend of [intent, authorize]) await exercise({ suspend, expiry: true })
  for (const switchDraft of ['before-render', 'after-render'] as const) {
    for (const suspend of [authorize, intent, submit, lookup]) {
      await exercise({ suspend, switchDraft, lost: suspend === lookup })
    }
  }
  for (const suspend of [intent, authorize, submit, lookup, setup]) await exercise({ suspend, lost: suspend === lookup })
  await exercise({ challenge: 'wrong-reference' })
  await exercise({ challenge: 'wrong-intent' })
  for (const challenge of ['wrong-card','no-card','expanded'] as const) await exercise({ challenge })
  for (const refresh of ['unavailable','missing','matched'] as const) await exercise({ refresh })
  await exercise({ challenge: 'valid', suspend: 'challenge' })
  await exercise({ challenge: 'valid' })
  await exercise({ challenge: 'valid', suspend: 'challenge', switchDraft: 'before-render' })
  await exercise({ recheck: 'failed', suspend: authorize })
  await exercise({ recheck: 'changed', suspend: authorize })
  await exercise({ recheck: 'unchanged', challenge: 'valid', suspend: 'challenge' })
  await exercise({ recheck: 'confirm' })
  await exercise({ recheck: 'card' })
  for (const silent of ['methods-body','setup-body','intent-body','authorize-body','submit-body'] as const) {
    await exercise({ silent })
  }
  for (const silent of ['save','setup-reply','intent','viewer'] as const) await exercise({ silent })
  for (const silent of ['challenge','challenge-reply'] as const) await exercise({ silent, challenge:'valid' })
  dom.window.close()
  console.log('Owner checkout checks passed')
}

void run().catch(error => { console.error(error); process.exit(1) })
