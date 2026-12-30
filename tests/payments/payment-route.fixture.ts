// A separate process keeps the simulated provider and auth bindings out of the Mocha suite.
import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { NextRequest } from 'next/server'
import {register} from 'tsconfig-paths'
import { stripeCheckoutMetadata } from '@/lib/payments/intent-metadata'
import { checkoutPaymentError } from '@/lib/orders/trusted-checkout'

type Row = Record<string, unknown>
const owner = randomUUID()
let signedIn: string | null = owner
const draft = randomUUID()
const orderId = randomUUID()
const revision = 'a'.repeat(64)
const proof = 'b'.repeat(64)
const request = { paymentIntentId: 'pi_simulated', paymentMethodId: 'pm_simulated', orderState: { orderId: draft } }
const inputs = {
  orderType: 'direct_mail', serviceLevel: 'full_service', recordCount: 2, mailPieceFormat: 'postcard_4x6',
  paperStock: 'standard_14pt', finish: 'matte', postageType: 'first_class_forever', postageIncluded: true,
  serverTotal: '2.50', quoteRevision: revision,
} as const
const tick = Date.now()
const review = {
  previewId: randomUUID(), draftRevision: new Date(tick - 3000).toISOString(),
  approvedAt: new Date(tick - 1000).toISOString(), expiresAt: new Date(tick + 1798000).toISOString(),
  amountCents: 250, pdfHash: 'c'.repeat(64),
}
const quote = { ok: true, amountCents: 250, pricingInputs: inputs, quoteRevision: revision, review }
const attempt: Row = { id: randomUUID(), owner_id: owner, draft_id: draft, quote_revision: revision,
  amount_cents: 250, intent_id: request.paymentIntentId, capture_before: null, charge_id: null,
  review_preview_id: review.previewId, review_draft_revision: review.draftRevision,
  review_approved_at: review.approvedAt, review_expires_at: review.expiresAt,
  review_pdf_hash: review.pdfHash, pending_draft_id: draft, closed_draft_revision: null }
const order: Row = {
  id: orderId, created_by: owner, status: 'submitted', stripe_payment_intent_id: request.paymentIntentId,
  payment_status: 'authorized', total_cost: 2.50, amount_authorized: 2.50, record_count: inputs.recordCount,
  metadata: { attempt_id: attempt.id, proof_sha256: proof, pricing_inputs: inputs, charge_id: 'ch_simulated',
    order_state: { payment: { paymentIntentId: request.paymentIntentId, livemode: false, quoteRevision: revision } } },
}
const tables: Record<string, Row[]> = {
  checkout_attempts: [attempt], orders: [], user_profiles: [{ user_id: owner, stripe_customer_id: 'buyer' }],
  order_drafts: [{ id: draft, user_id: owner, status: 'active' }],
}
let writeFails = false
const db = { from(name: string) {
  const filter: Row = {}
  let patch: Row | undefined
  const read = () => {
    const row = tables[name].find(item => Object.entries(filter).every(([field, value]) => {
      const [key, property] = field.split('->>')
      return ((property ? (item[key] as Row)?.[property] : item[key]) ?? null) === value
    }))
    if (!row) return { data: null }
    if (patch && writeFails) return { error: true }
    if (patch) Object.assign(row, patch)
    return { data: structuredClone(row) }
  }
  return {
    select() { return this }, gt() { return this },
    eq(k: string, v: unknown) { filter[k] = v; return this },
    is(k: string, v: unknown) { filter[k] = v; return this },
    match(fields: Row) { Object.assign(filter, fields); return this },
    update(fields: Row) { patch = fields; return this },
    single: read, maybeSingle: read,
  }
} }

const original = {
  id: request.paymentIntentId, currency: 'usd', amount: 250, customer: 'buyer', capture_method: 'manual',
  livemode: false, status: 'requires_payment_method',
  metadata: { ...stripeCheckoutMetadata(owner, inputs), attempt_id: attempt.id },
}
const expires = Math.floor(Date.now() / 1000) + 86400
const card = { capture_before: expires }
const hold = {
  ...original, status: 'requires_capture', amount_capturable: 250, payment_method: request.paymentMethodId,
  latest_charge: { id: 'ch_simulated', captured: false, amount: 250, amount_captured: 0, amount_refunded: 0,
    payment_intent: original.id, disputed: false, customer: 'buyer', currency: 'usd', payment_method_details: { card } },
}
const challenge = { ...original, status: 'requires_action', payment_method: request.paymentMethodId,
  client_secret: 'simulated_action' }
let payment: Row = original
let confirmation: Row = hold
const calls: string[] = []
let duringCard: (() => void) | undefined
let afterConfirm: (() => void) | undefined
const returnedCard: Row = { id:request.paymentMethodId, type:'card', card:{}, customer:'buyer', livemode:false }
class SimulatedStripe {
  static errors = { StripeError: class extends Error {} }
  paymentMethods = { retrieve: () => { duringCard?.(); return returnedCard } }
  paymentIntents = {
    retrieve: () => { calls.push('read'); return structuredClone(payment) },
    confirm: () => { calls.push('confirm'); payment = confirmation; afterConfirm?.(); return structuredClone(payment) },
    capture: () => { calls.push('capture'); throw Error('Unexpected capture') },
    cancel: () => {
      calls.push('release')
      payment = { ...payment, status: 'canceled' }
      throw Error('Interrupted release response')
    },
  }
}

function stub(name: string, exports: unknown) {
  const id = require.resolve(name)
  require.cache[id] = { id, filename: id, loaded: true, exports } as NodeModule
}

async function checkSavedCards() {
  const profile = tables.user_profiles[0]
  const customer = { id: 'buyer', livemode: false, metadata: { userId: owner, source: 'yellowlettershop' } }
  const method = { id: request.paymentMethodId, type: 'card', customer: customer.id, livemode: false,
    card: { brand: 'visa', exp_month: 5, exp_year: 2030, last4: '4242' } }
  const setup = { customer: customer.id, metadata: { user_id: owner }, livemode: false, client_secret: 'mock' }
  const actions: string[] = []
  let stopCustomer: AbortController | undefined
  let stopCard: AbortController | undefined
  let duplicate = false
  let moveAt = ''
  const move = (stage: string) => { if (moveAt === stage) profile.stripe_customer_id = 'other' }
  stub('@/lib/payments/stripe-config', { requireStripe: () => ({
    customers: {
      retrieve: () => { actions.push('customer'); move('lookup'); stopCustomer?.abort(); return customer },
      create: () => { actions.push('create'); return customer },
    },
    setupIntents: { create: () => { actions.push('setup'); move('setup'); return setup } },
    paymentMethods: {
      list: () => { actions.push('list'); move('list'); return { data: duplicate ? [method, method] : [method] } },
      retrieve: () => { actions.push('method'); move('remove'); stopCard?.abort(); return method },
      detach: () => { actions.push('detach'); return { ...method, customer: null } },
    },
  }) })
  const api = await import('../../app/api/payments/methods/route')
  const setupApi = await import('../../app/api/payments/setup-intent/route')
  const path = 'http://localhost/api/payments/methods'
  const cards = () => api.GET(new NextRequest(path), {})
  const add = () => setupApi.POST(new NextRequest('http://localhost/api/payments/setup-intent', { method: 'POST' }), {})
  const remove = (query = '?id=' + method.id) => api.DELETE(new NextRequest(path + query, { method: 'DELETE' }), {})
  const unsafe = await api.POST(new NextRequest(path, { method: 'POST',
    body: JSON.stringify({ paymentMethodId: method.id, setAsDefault: true }) }), {})
  assert.equal(unsafe.status, 405)
  assert.equal((await remove('?id=pm_first&id=pm_other')).status, 400)
  signedIn = null
  assert.equal((await cards()).status, 401)
  assert.equal((await add()).status, 401)
  assert.equal((await remove()).status, 401)
  signedIn = randomUUID()
  assert.notEqual((await cards()).status, 200)
  assert.notEqual((await remove()).status, 200)
  signedIn = owner
  assert.equal(actions.length, 0)
  for (const [url, verb, endpoint] of [
    [path, 'GET', api.GET], [path+'?id='+method.id,'DELETE',api.DELETE],
    ['http://localhost/api/payments/setup-intent', 'POST',setupApi.POST],
  ] as const) {
    const req = new NextRequest(url, { method:verb, headers:{'X-YLS-Viewer':randomUUID()} })
    const result = await endpoint(req, {})
    assert.equal(result.status, 409)
    assert.equal(result.headers.get('cache-control'), 'private, no-store')
    assert.deepEqual(await result.json(), { error:'Open this mailing again.' })
  }
  assert.equal(actions.length, 0)
  profile.stripe_customer_id = null
  assert.deepEqual(await (await cards()).json(), [])
  assert.equal((await remove()).status, 404)
  assert.equal(actions.length, 0)
  profile.stripe_customer_id = customer.id
  customer.metadata.userId = randomUUID()
  assert.equal((await cards()).status, 409)
  assert.notEqual((await add()).status, 200)
  assert.equal((await remove()).status, 409)
  assert.deepEqual(actions, ['customer', 'customer', 'customer'])
  customer.metadata.userId = owner
  method.customer = 'other'
  assert.equal((await cards()).status, 409)
  assert.equal((await remove()).status, 404)
  assert.equal(actions.includes('detach'), false)
  method.customer = customer.id
  stopCustomer = new AbortController()
  const aborted = await setupApi.POST(new NextRequest('http://localhost/api/payments/setup-intent', {
    method:'POST', signal:stopCustomer.signal,
  }), {})
  stopCustomer = undefined
  assert.equal(aborted.status, 409)
  assert.equal(actions.includes('setup'), false)
  stopCard = new AbortController()
  const retained = await api.DELETE(new NextRequest(path + '?id=' + method.id, {
    method:'DELETE', signal:stopCard.signal,
  }), {})
  stopCard = undefined
  assert.equal(retained.status, 409)
  assert.equal(actions.includes('detach'), false)
  for (const stage of ['lookup','list','remove','setup']) {
    const started = actions.length
    moveAt = stage
    const reply = await (stage === 'remove' ? remove() : stage === 'list' ? cards() : add())
    moveAt = ''
    assert.equal(profile.stripe_customer_id, 'other')
    assert.equal(reply.status, 409, stage)
    assert.deepEqual(Object.keys(await reply.json()), ['error'])
    const newer = actions.slice(started)
    assert.equal(newer.includes('detach'), false)
    assert.equal(newer.includes('setup'), stage === 'setup')
    assert.equal(newer.includes('create'), false)
    profile.stripe_customer_id = customer.id
  }
  duplicate = true
  assert.equal((await cards()).status, 409)
  duplicate = false
  method.id = 'wrong'
  assert.equal((await cards()).status, 409)
  method.id = request.paymentMethodId
  const response = await cards()
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'private, no-store')
  const [card] = await response.json()
  assert.equal(card.id, method.id)
  assert.equal(card.customer, undefined)
  setup.customer = 'other'
  const wrong = await add()
  assert.equal(wrong.status, 409)
  assert.equal((await wrong.json()).clientSecret, undefined)
  setup.customer = customer.id
  assert.equal((await add()).status, 200)
  assert.equal((await remove()).status, 200)
  assert.equal(actions.filter(action => action === 'detach').length, 1)
  assert.equal(actions.includes('create'), false)

  const admin = await import('../../app/api/admin/orders/[orderId]/payment/route')
  const refund = (action = 'refund',expectedRefundedCents:number|null=0) => admin.POST(new NextRequest('http://localhost/api/admin/orders/' + orderId + '/payment', {
    method: 'POST', body: JSON.stringify({ action, paymentIntentId: 'pi_other', operationId: randomUUID(), amount: 50,expectedRefundedCents }),
  }))
  const total = actions.length
  signedIn = null
  assert.equal((await refund()).status, 401)
  signedIn = owner
  for (const role of ['user', 'member', 'owner']) {
    profile.role = role
    assert.equal((await refund()).status, 403)
  }
  for (const role of ['admin', 'super_admin']) {
    profile.role = role
    assert.equal((await refund('capture')).status, 400)
    for (const value of [null,-1,1.2]) assert.equal((await refund('refund',value)).status,400)
    assert.equal((await refund()).status, 409)
  }
  assert.equal(actions.length, total)
  const operationId=randomUUID()
  const replay:Row = {id:operationId,order_id:orderId,intent_id:request.paymentIntentId,actor_id:owner,
    amount_cents:50,staff_note:null}
  tables.refund_operations=[replay]
  const switched=await admin.POST(new NextRequest('http://localhost/api/admin/orders/'+orderId+'/payment',{
    method:'POST',headers:{'X-YLS-Viewer':randomUUID()},body:JSON.stringify({action:'refund',
      paymentIntentId:request.paymentIntentId,operationId,amount:50,expectedRefundedCents:0}),
  }))
  assert.equal(switched.status,409)
  assert.equal((await switched.json()).error,'Account changed.')
  for (const status of ['reserved','pending','failed','canceled','succeeded']) {
    Object.assign(replay,{status,provider_id:status==='reserved' ? null : 're_fictional'})
    const result=await admin.POST(new NextRequest('http://localhost/api/admin/orders/'+orderId+'/payment',{
      method:'POST',headers:{'X-YLS-Viewer':owner},body:JSON.stringify({action:'refund',paymentIntentId:request.paymentIntentId,
        operationId,amount:50,expectedRefundedCents:0}),
    }))
    assert.equal(result.status,['reserved','pending'].includes(status)?202:200)
    assert.deepEqual(await result.json(),{status,operationId})
    assert.equal(result.headers.get('X-YLS-Viewer'),'matched')
    assert.equal(result.headers.get('cache-control'),'private, no-store')
  }
  assert.equal(actions.length,total)
}

async function run() {
  register({ baseUrl:process.cwd(), paths:{ '@/*':['./*'], 'server-only':['node_modules/next/dist/compiled/server-only/empty.js'] } })
  process.env.STRIPE_SECRET_KEY = 'sk_test_simulated'
  global.fetch = async () => { throw Error('Network disabled') }
  stub('stripe', SimulatedStripe)
  stub('@/utils/supabase/server', { createClient: () => ({
    auth: { getUser: () => ({ data: { user: signedIn ? { id: signedIn } : null } }) },
  }) })
  stub('@/utils/supabase/service', { createClient: () => db, createServiceClient: () => db })
  stub('@/lib/orders/pricing-config', { loadPricingConfig: () => ({}) })
  stub('@/lib/orders/trusted-checkout', { checkoutPaymentError, loadTrustedCheckout: () => quote })
  stub('@/lib/orders/generate-proof', {})
  stub('@/lib/email', {})
  stub('@/lib/email/templates', {})
  let productionChecks = 0
  stub('@/lib/orders/recheck-production', { recheckProduction: () => {
    if (++productionChecks === 2) card.capture_before = 1
    return null
  } })

  const post = async (path: string, body: Row, expected: number) => {
    const route = await import('../../app/api/' + path + '/route')
    const url = 'http://localhost/api/' + path.replace('[orderId]', orderId)
    const response = await route.POST(new NextRequest(url, { method: 'POST', body: JSON.stringify(body) }))
    const result = await response.json()
    assert.equal(response.status, expected, path + ' ' + response.status + ' ' + JSON.stringify(result))
    return result
  }
  const confirm = (status: number) => post('payments/authorize', request, status)
  await post('payments/authorize', { ...request, paymentIntentId: 'pi_other' }, 409)
  assert.equal(calls.length, 0)

  attempt.review_preview_id = randomUUID()
  await confirm(409)
  assert.equal(calls.length, 0)
  attempt.review_preview_id = review.previewId
  for (const patch of [{id:'pm_other'}, {type:'bank'}, {card:null}, {customer:'other'}, {livemode:true}]) {
    const saved = { ...returnedCard }
    Object.assign(returnedCard, patch)
    await confirm(403)
    Object.assign(returnedCard, saved)
  }
  duringCard = () => { tables.user_profiles[0].stripe_customer_id = 'different' }
  await confirm(409)
  duringCard = undefined
  tables.user_profiles[0].stripe_customer_id = 'buyer'
  assert.equal(calls.includes('confirm'), false)
  confirmation = { ...challenge, id: 'pi_other' }
  assert.equal((await confirm(409)).clientSecret, undefined)
  payment = original
  confirmation = { ...original, status: 'requires_payment_method' }
  await confirm(400)
  confirmation = challenge
  afterConfirm = () => { tables.user_profiles[0].stripe_customer_id = 'different' }
  assert.equal((await confirm(409)).clientSecret, undefined)
  afterConfirm = undefined
  tables.user_profiles[0].stripe_customer_id = 'buyer'
  const challengeCalls = calls.filter(call => call === 'confirm').length
  assert.equal((await confirm(200)).clientSecret, challenge.client_secret)
  assert.equal(calls.filter(call => call === 'confirm').length, challengeCalls)
  const attempts = calls.filter(call => call === 'confirm').length
  assert.equal((await confirm(200)).status, 'requires_action')
  payment = hold
  writeFails = true
  await confirm(409)
  assert.equal(attempt.capture_before, null)
  assert.equal(attempt.charge_id, null)
  writeFails = false
  assert.equal((await confirm(200)).status, 'succeeded')
  const saved = new Date(expires * 1000).toISOString()
  assert.equal(attempt.capture_before, saved)
  await confirm(200)
  payment = { ...hold, latest_charge: { ...hold.latest_charge, id: 'ch_replaced' } }
  await confirm(409)
  assert.equal(attempt.charge_id, hold.latest_charge.id)
  payment = hold
  for (const cutoff of [1, expires + 1]) {
    card.capture_before = cutoff
    await confirm(409)
    assert.equal(attempt.capture_before, saved)
  }
  assert.equal(calls.filter(call => call === 'confirm').length, attempts)
  card.capture_before = expires

  tables.orders.push(order)
  attempt.order_id = orderId
  attempt.closed_draft_revision = review.draftRevision
  attempt.pending_draft_id = null
  const metadata = order.metadata as Row
  metadata.capture_before = saved
  const submit = (orderId: string, status: number) => post('orders/submit',
    { orderState: { orderId, payment: { paymentIntentId: request.paymentIntentId } } }, status)
  await submit(randomUUID(), 409)
  metadata.charge_id = 'ch_replaced'
  await submit(draft, 409)
  metadata.charge_id = hold.latest_charge.id
  assert.equal((await submit(draft, 200)).orderId, orderId)
  const previousCalls = calls.length
  tables.user_profiles[0].stripe_customer_id = 'other'
  assert.equal((await submit(draft, 200)).orderId, orderId)
  assert.equal(calls.length, previousCalls)
  tables.user_profiles[0].stripe_customer_id = 'buyer'

  const decide = (body: Row, status: number) => post('orders/[orderId]/approve', body, status)
  const before = calls.length
  signedIn = null
  await decide({ action: 'reject' }, 401)
  signedIn = randomUUID()
  await decide({ action: 'reject' }, 404)
  await decide({ action: 'approve', proofRevision: proof }, 404)
  assert.equal(calls.length, before)
  signedIn = owner
  delete metadata.charge_id
  await decide({ action: 'approve', proofRevision: proof }, 409)
  await decide({ action: 'reject' }, 409)
  assert.equal(calls.length, before)
  assert.ok(!order.proof_approved_at && !attempt.decision)
  metadata.charge_id = hold.latest_charge.id
  // A cancellation must still identify an unused hold and the same deadline.
  for (const [row,key,value] of [
    [hold.latest_charge,'captured',undefined],[hold.latest_charge,'amount_captured',1],
    [hold.latest_charge,'amount_refunded',1],[hold,'amount_capturable',249],
    [card,'capture_before',expires+5],[attempt,'capture_before',new Date((expires+5)*1000).toISOString()],
    [order,'captured_at',saved],[order,'refunded_at',saved],[order,'amount_authorized',2.51],
    [attempt,'decided_at',new Date().toISOString()],
  ] as [Row,string,unknown][]) {
    const originalValue=row[key]
    row[key]=value
    try {
      await decide({action:'reject'},409)
      assert.ok(!attempt.decision && !calls.includes('release'))
    } finally {row[key]=originalValue}
  }
  const priceReads = calls.length
  for (const count of [null, 0, 1.5, inputs.recordCount + 1]) {
    order.record_count = count
    await decide({action:'approve',proofRevision:proof},409)
    assert.equal(calls.length,priceReads)
    assert.ok(!order.proof_approved_at && !attempt.decision)
  }
  order.record_count = inputs.recordCount
  const closing = Math.floor(Date.now() / 1000) + 4 * 3600
  card.capture_before = closing
  metadata.capture_before = attempt.capture_before = new Date(closing * 1000).toISOString()
  const denied = await decide({ action: 'approve', proofRevision: proof }, 409)
  assert.match(String(denied.error), /approval has closed/)
  assert.equal(productionChecks, 0)
  assert.ok(!order.proof_approved_at && !attempt.decision && !calls.includes('capture'))
  await decide({ action: 'reject' }, 500)
  assert.equal(attempt.decision, 'release')
  assert.equal((await decide({ action: 'reject' }, 200)).status, 'rejected')
  assert.equal(calls.filter(call => call === 'release').length, 1)
  assert.equal(order.payment_status, 'canceled')
  await decide({ action: 'approve', proofRevision: proof }, 409)

  // Independent hold that expires during the final proof check.
  card.capture_before = expires
  metadata.capture_before = attempt.capture_before = saved
  payment = hold
  Object.assign(order, { payment_status: 'authorized', status: 'submitted' })
  attempt.decision = null
  attempt.decided_at = null
  await decide({ action: 'approve', proofRevision: proof }, 409)
  assert.equal(productionChecks, 2)
  assert.equal(calls.includes('capture'), false)
  await checkSavedCards()
  console.log('Verified payment recovery')
}

run().catch(error => { console.error(error); process.exitCode = 1 })
