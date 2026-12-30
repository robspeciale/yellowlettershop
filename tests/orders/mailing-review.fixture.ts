// One isolated process. No provider is loaded or contacted by a status request.
import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { NextRequest } from 'next/server'
import { projectedPackage, receiptFields } from '@/lib/fulfillment/production-evidence'
import { evaluateOwnedFinishedJob } from '@/lib/orders/validation-job'
import { proofReview } from '@/lib/orders/proof-review'
import { orderRecoveryMessage, type OrderSummary } from '@/lib/orders/order-summary'

type Row = Record<string, unknown>
const owner = randomUUID(), staff = randomUUID(), other = randomUUID(), id = randomUUID()
const source = {
  id: randomUUID(), first_name:'Fictional', last_name:'Recipient', address_line_1:'15 Test Road',
  address_line_2:'', city:'Boston', state:'MA', zip:'02108', company:'', email:'', phone:'',
}
const validated = {
  ...source, is_deliverable:true, was_standardized:true, validation_errors:null,
  standardized_address:{ address_line_1:'15 TEST RD', address_line_2:'', city:'BOSTON', state:'MA', zip:'02108', zip_plus_4:'0007' },
}
const job = {
  id: randomUUID(), user_id:owner, total_records:1, deliverable_count:1, status:'completed',
  completed_at:new Date().toISOString(), records_data:[source], validated_records:[validated],
  column_mapping:{ validationMode:'live', mailingListId:null },
}
const snapshot = evaluateOwnedFinishedJob(job,owner)
assert.ok(snapshot.ok)
const proof = 'c'.repeat(64), capture = new Date(Date.now() + 86400000).toISOString()
const cardId = randomUUID()
const sender = {
  contactCardId:cardId, contactCardData:{
    id:cardId, userId:owner, firstName:'Example', lastName:'Sender', company:'Synthetic Mail',
    email:'sender@example.invalid', phone:'202-555-0167',
    address:{ address_line_1:'22 Example Road', address_line_2:'', city:'Boston', state:'MA', zip_code:'02108' },
  },
}
const originalCard = {
  id:cardId, user_id:owner, is_soft_deleted:false, first_name:'Example', last_name:'Sender', company:'Synthetic Mail',
  email:'sender@example.invalid', phone:'202-555-0167', street_address:'22 Example Road', suite_unit_apt:null,
  city:'Boston', state:'MA', zip_code:'02108',
}
let card: Row | null = originalCard
let senderChecks = 0
let cardOffline = false
const state = { payment:{paymentIntentId:'pi_fictional',quoteRevision:'approved-revision',livemode:false}, validationJobId:job.id, fulfillmentRecipients:snapshot.recipients, designAndContent:{ contactCard:sender } }
const metadata = { pricing_inputs:{quoteRevision:'approved-revision'}, validation_job_id:job.id, order_state:state, proof_sha256:proof,
  capture_before:capture, attempt_id:randomUUID(), charge_id:'ch_fictional' }
const order: Row = { id, status:'submitted', created_by:owner, payment_status:'authorized',
  proof_urls:[owner+'/proofs/order-'+id+'-'+proof+'.pdf'], metadata, record_count:1,
  proof_approved_at:null, stripe_payment_intent_id:'pi_fictional', amount_authorized:12, total_cost:12 }
const attempt = { id:metadata.attempt_id, owner_id:owner, order_id:id, intent_id:order.stripe_payment_intent_id,
  charge_id:metadata.charge_id, capture_before:capture, amount_cents:1200, quote_revision:'approved-revision',
  decision:null as string | null }
const blocked = { mailing_lists: { created_by: owner }, id:randomUUID(), address_line1:source.address_line_1, zip_code:source.zip, status:'doNotContact' }
let current: string | null = owner
let role = 'admin'
let exclusions: Row[] = []
let dispatch: Row | null = null
let previous: Row | null = null
let older: Row[] = []
let dispatchFailure = false
let offline = false
let requests = 0, reads = 0, checks = 0

function stub(name:string, exports:unknown) {
  const path = require.resolve(name)
  require.cache[path] = { id:path, filename:path, loaded:true, exports } as NodeModule
}

const db = { from(table:string) {
  const filters: Row = {}
  let fields = ''
  function one() {
    if (table === 'user_profiles') {
      assert.equal(filters.user_id,current)
      return { data: { role:current === staff ? role : 'member' } }
    }
    if (table === 'orders') {
      reads++
      assert.equal(filters.id,id)
      if (current !== staff) assert.equal(filters.created_by,current)
      if (current === staff && fields.includes('order_dispatches(')) {
        assert.doesNotMatch(fields,/\berror\b|response/)
        return { data:structuredClone({ ...order, order_dispatches:[dispatch,previous,...older].filter(Boolean).slice(0,21) }) }
      }
      return { data:current === staff || current === owner ? structuredClone(order) : null }
    }
    if (table === 'checkout_attempts') {
      assert.deepEqual(filters,{ id:attempt.id, owner_id:owner, order_id:id, intent_id:attempt.intent_id })
      assert.match(fields,/quote_revision/)
      assert.match(fields,/amount_cents/)
      return { data:structuredClone(attempt) }
    }
    if (table === 'contact_cards') {
      senderChecks++
      assert.deepEqual(filters,{ id:cardId, user_id:owner, is_soft_deleted:false })
      if (cardOffline) throw Error('private test error')
      return { data:card && Object.entries(filters).every(([key,value]) => card?.[key] === value)
        ? structuredClone(card) : null }
    }
    assert.equal(table,'accuzip_validation_jobs')
    checks++
    assert.deepEqual(filters,{ user_id:owner, id:job.id })
    if (offline) throw Error('private test error')
    return { data:structuredClone(job) }
  }
  return {
    select(s:string) { fields=s; return this },
    eq(k:string,v:unknown) { filters[k]=v; return this },
    match(q:Row) { Object.assign(filters,q); return this },
    in(k:string,ids:string[]) { assert.equal(k,'id'); assert.deepEqual(ids,[id]); return this },
    order() { return this }, or() { return this },
    single:one, maybeSingle:one,
    range() {
      assert.equal(table,'mailing_list_records')
      assert.equal(filters['mailing_lists.created_by'],owner)
      return { data:structuredClone(exclusions), count:exclusions.length }
    },
    limit(n:number,options?:{ referencedTable?:string }) {
      assert.equal(table,'orders')
      if (current === staff) {
        assert.equal(n,21)
        assert.equal(options?.referencedTable,'order_dispatches')
        return this
      }
      assert.equal(filters.created_by,current)
      if (!options) return { data:current === owner ? [{ ...structuredClone(order), revision:metadata.proof_sha256 }] : [] }
      assert.equal(options.referencedTable,'order_dispatches')
      assert.equal(n,21)
      assert.match(fields,/review_hold:package->>reviewHold/)
      assert.ok(fields.includes(receiptFields))
      assert.doesNotMatch(fields,/(?:,|\()package[,)]/)
      if (dispatchFailure) throw Error('private test error')
      const latest = [dispatch,previous,...older].filter((row):row is Row => !!row).slice(0,n)
        .map(({ package:info,...row }) => ({ ...row, ...projectedPackage(info) }))
      return { data:[{ id, created_by:owner, status:order.status, payment_status:order.payment_status,
        vendor_assignments:null, tracking_numbers:null, order_dispatches:latest }] }
    },
  }
} }

async function run() {
  process.env.STRIPE_SECRET_KEY='sk_test_offline'
  global.fetch = async () => { requests++; throw Error('No external requests allowed') }
  stub('@/utils/supabase/server',{ createClient:() => ({ auth:{ getUser:() => ({
    data:{ user:current ? { id:current } : null },
  }) } }) })
  stub('@/utils/supabase/service',{ createClient:()=>db, createServiceClient:()=>db })
  stub('@/lib/fulfillment/dispatch-service',{})
  stub('@/lib/fulfillment/dispatch-status',{})
  const detail = await import('../../app/api/orders/[orderId]/route')
  const list = await import('../../app/api/orders/route')
  const admin = await import('../../app/api/admin/orders/[orderId]/dispatch/route')
  const get = () => detail.GET(new NextRequest('http://localhost/api/orders/'+id),{})
  const view = () => admin.GET(new NextRequest('http://localhost/api/admin/orders/'+id+'/dispatch'))
  const listOrders = () => list.GET(new NextRequest('http://localhost/api/orders'),{})
  async function read(request:() => Promise<Response>) {
    const response = await request()
    assert.equal(response.status,200)
    assert.equal(response.headers.get('cache-control'),'private, no-store')
    const body = await response.json()
    const json = JSON.stringify(body)
    for (const value of [owner,job.id,source.id,metadata.attempt_id,metadata.charge_id,'pi_fictional',
      cardId,originalCard.email,originalCard.street_address,originalCard.company,'33 Changed Road',
      source.address_line_1,source.first_name,'private test error','private payload','doNotContact','records_data']) {
      assert.ok(!json.includes(value),'Do not expose internal details')
    }
    return body
  }
  async function customer(review?:string) {
    current = owner
    const summary:OrderSummary = (await read(get)).order
    assert.equal(summary.mailingReview,review)
    if (review) {
      assert.equal(summary.displayStatus,'review')
      assert.equal(summary.trackingNumber,null)
      assert.equal(summary.trackingCarrier,null)
      assert.match(orderRecoveryMessage(summary),/support@yellowlettershop.com/)
      assert.match(orderRecoveryMessage(summary),/do not pay/i)
      if (review === 'sender') assert.match(orderRecoveryMessage(summary),/sender and return address/i)
      assert.equal(proofReview(summary).canApprove,false)
      assert.equal(proofReview(summary).canReconcile,false)
    }
    if (order.proof_urls) assert.equal(summary.proofUrl,'/api/orders/'+id+'/proof?revision='+proof)
    return summary
  }
  async function operator(review?:string) {
    current = staff
    const response = await read(view)
    assert.equal(response.mailingReview,review)
    assert.equal(response.submissionEnabled,false)
    if (review && response.dispatch) assert.equal(response.dispatch.package.safeToRetry,false)
  }

  const mismatch = await detail.GET(new NextRequest('http://localhost/api/orders/'+id,
    { headers:{ 'X-YLS-Viewer':other } }),{})
  assert.equal(mismatch.status,409)
  assert.equal(reads,0)
  const matched = await detail.GET(new NextRequest('http://localhost/api/orders/'+id,
    { headers:{ 'X-YLS-Viewer':owner } }),{})
  assert.equal(matched.status,200)
  assert.equal(matched.headers.get('X-YLS-Viewer'),'matched')
  const beforeSenders = senderChecks
  const initial = structuredClone(order)
  const now = job.completed_at
  assert.ok(proofReview(await customer()).canApprove)
  await operator()
  assert.equal(senderChecks,beforeSenders+2)
  for (card of [{ ...originalCard, street_address:'33 Changed Road' }, { ...originalCard, is_soft_deleted:true },
    { ...originalCard, user_id:other }, null]) {
    assert.ok(proofReview(await customer('sender')).canRelease)
    await operator('sender')
  }
  card = originalCard
  cardOffline = true
  assert.ok(proofReview(await customer('sender')).canRelease)
  attempt.decision = 'capture'
  assert.equal(proofReview(await customer('sender')).canRelease,false)
  attempt.decision = null
  await operator('sender')
  cardOffline = false
  // Older orders can have only the flat selection. Conflicting copies need review.
  const legacy = { ...state, designAndContent:undefined, contactCard:sender }
  order.metadata = { ...metadata, order_state:legacy }
  assert.ok(proofReview(await customer()).canApprove)
  await operator()
  for (const selection of [{ ...legacy, contactCard:undefined },
    { ...state, contactCard:{ ...sender, contactCardData:{ ...sender.contactCardData, company:'Changed' } } }]) {
    order.metadata = { ...metadata, order_state:selection }
    await customer('sender')
    await operator('sender')
  }
  order.metadata = metadata
  assert.deepEqual(order,initial)
  const beforeExclusion = senderChecks
  exclusions = [blocked]
  assert.ok(proofReview(await customer('excluded')).canRelease)
  await operator('excluded')
  assert.equal(senderChecks,beforeExclusion)
  order.proof_urls = null
  assert.ok(proofReview(await customer('excluded')).canRelease)
  order.proof_urls = initial.proof_urls
  attempt.amount_cents++
  assert.equal(proofReview(await customer('excluded')).canRelease,false)
  attempt.amount_cents--
  attempt.quote_revision = 'different'
  assert.equal(proofReview(await customer('excluded')).canRelease,false)
  attempt.quote_revision = metadata.pricing_inputs.quoteRevision
  attempt.decision = 'capture'
  assert.equal(proofReview(await customer('excluded')).canRelease,false)
  attempt.decision = null
  order.proof_approved_by = other
  assert.equal(proofReview(await customer('excluded')).canRelease,false)
  exclusions = []
  await customer('production')
  assert.equal((await read(listOrders)).orders[0].displayStatus,'review')
  order.proof_approved_at = now
  await customer('production')
  assert.equal((await read(listOrders)).orders[0].displayStatus,'review')
  order.proof_approved_at = null
  await operator('production')
  delete order.proof_approved_by
  current = owner
  order.proof_urls = [other+'/proofs/order-'+id+'-'+proof+'.pdf']
  for (const held of [(await read(listOrders)).orders[0],(await read(get)).order]) {
    assert.equal(held.displayStatus,'review')
    assert.equal(held.proofUrl,null)
  }
  order.proof_urls = initial.proof_urls
  exclusions = [blocked]
  attempt.decision = 'capture'
  order.proof_approved_at = now
  order.proof_approved_by = owner
  assert.equal(proofReview(await customer('excluded')).canRelease,false)
  order.payment_status = 'captured'
  order.amount_captured = 12
  order.captured_at = now
  Object.assign(attempt,{decided_at:now})
  assert.equal(proofReview(await customer('excluded')).canRelease,false)
  await operator('excluded')
  exclusions = []
  assert.ok(proofReview(await customer()).canReconcile)
  for (const status of ['submitted','processing']) {
    order.status = status
    exclusions = [{ ...blocked, status:'returnedMail' }]
    await customer('excluded')
    await operator('excluded')
    exclusions = []
    job.completed_at = new Date(0).toISOString()
    await customer('unverified')
    job.completed_at = now
    job.user_id = other
    await customer('unverified')
    job.user_id = owner
    metadata.validation_job_id = other
    await customer('unverified')
    metadata.validation_job_id = job.id
    order.record_count = 2
    await customer('unverified')
    order.record_count = 1
    const recipients = state.fulfillmentRecipients
    state.fulfillmentRecipients = [{ ...recipients[0],id:randomUUID() }]
    await customer('unverified')
    state.fulfillmentRecipients = recipients
    offline = true
    await customer('unverified')
    await operator('unverified')
    offline = false
    card = null
    assert.equal(proofReview(await customer('sender')).canRelease,false)
    await operator('sender')
    card = originalCard
    await customer()
  }
  const clean = structuredClone(order)
  dispatch = { id:randomUUID(), order_id:id, vendor_id:randomUUID(), status:'failed', dispatched_at:now,
    package:{ purpose:'proof_preparation', safeToRetry:true, retryStage:'file_staging',
      reviewHold:'excluded_address', path:'private payload' }, response:'private payload', error:'private payload' }
  const last = checks
  for (const [reason, expected] of [['excluded_address','excluded'],['production','production'],['unknown','production']]) {
    const info = dispatch.package as Row
    info.reviewHold = reason
    await customer(expected)
    const listing = (await read(listOrders)).orders[0]
    assert.equal(listing.displayStatus,'review')
    assert.equal(listing.mailingReview,expected)
    await operator(expected)
  }
  assert.equal(checks,last,'Do not revalidate an order with a recorded hold')
  // Stale columns on an existing attempt cannot speak for a printer release.
  Object.assign(dispatch, { tracking_number:'private payload', tracking_carrier:'private payload',
    shipped_at:now, delivered_at:now })
  const noShipment = (attempt:Row) => {
    for (const key of ['tracking_number', 'tracking_carrier', 'shipped_at', 'delivered_at']) {
      assert.equal(attempt[key] ?? null, null)
    }
  }
  dispatch.package = { safeToRetry:true, retryStage:'file_staging' }
  await operator('production')
  noShipment((await read(view)).dispatch)
  Object.assign(dispatch, { tracking_number:null, tracking_carrier:null, shipped_at:null, delivered_at:null, accepted_at:now })
  await operator('production')
  assert.equal((await read(view)).dispatch.accepted_at,null)
  dispatch.accepted_at = null
  for (const receipt of [{ outcome:'accepted' }, { apiTest:false }, { shipmentNotice:'review' }, { proofRevision:1 }]) {
    dispatch.package = { safeToRetry:true, retryStage:'file_staging', ...receipt }
    await operator('production')
  }
  dispatch.package = { safeToRetry:true, retryStage:'file_staging' }
  for (const column of ['vendor_assignments','shipped_at','delivered_at','tracking_numbers']) {
    order[column] = column.endsWith('_at') ? now : {}
    await operator('production')
    delete order[column]
  }
  const safe = await read(view)
  assert.equal(safe.mailingReview,undefined)
  assert.deepEqual(safe.dispatch.package,{safeToRetry:true,retryStage:'file_staging'})
  noShipment(safe.dispatch)
  assert.equal(safe.submissionEnabled,false)
  const staged = (i:number):Row => ({ ...dispatch, id:randomUUID(), dispatched_at:new Date(Date.parse(now)-1000*i).toISOString() })
  previous = staged(1)
  older = [{ ...staged(2), package:{ ...(dispatch.package as Row), outcome:'accepted' } }]
  await operator('production')
  await customer('production')
  older = [staged(1)]
  await operator('production')
  older = Array.from({ length:17 },(_,i) => staged(i+2))
  await operator()
  assert.equal((await read(view)).dispatch.package.safeToRetry,true)
  older.push(staged(19))
  await operator('production')
  assert.equal((await read(view)).dispatch.package.safeToRetry,false)
  older.push(staged(20))
  await operator('production')
  assert.equal((await read(view)).dispatch,null)
  older = []
  previous = null
  card = null
  await operator('sender')
  card = originalCard
  exclusions = [blocked]
  await operator('excluded')
  const confirmed = checks
  previous = { ...dispatch, id:randomUUID() }
  await customer('production')
  await operator('production')
  assert.equal((await read(view)).dispatch,null)
  previous.dispatched_at = new Date(0).toISOString()
  previous.order_id = other
  await operator('production')
  await customer('production')
  previous = null
  dispatchFailure = true
  await customer('production')
  dispatchFailure = false
  dispatch.status = 'accepted'
  dispatch.package = { purpose:'proof_preparation' }
  current = staff
  const proofOnly = await read(view)
  assert.equal(proofOnly.dispatch.package.proofOnly, true)
  assert.equal(proofOnly.dispatch.package.productionVerified, undefined)
  noShipment(proofOnly.dispatch)
  // A legacy attempt and a stored claim of release both lack an independent
  // production record. Preserve the original evidence for manual review.
  for (const info of [{}, { productionVerified:true }, { apiTest:true, productionVerified:true }]) {
    dispatch.package = info
    await customer('production')
    await operator('production')
    const held = await read(view)
    assert.equal(held.dispatch?.package?.productionVerified, undefined)
    noShipment(held.dispatch)
    assert.deepEqual(dispatch.package, info)
  }
  assert.equal(checks,confirmed,'Do not revalidate an accepted job')
  const prior = reads
  current = other
  assert.equal((await get()).status,404)
  assert.deepEqual((await read(listOrders)).orders,[])
  assert.equal((await view()).status,403)
  current = staff
  role = 'member'
  assert.equal((await view()).status,403)
  current = null
  assert.equal((await get()).status,401)
  assert.equal((await view()).status,401)
  assert.equal(reads,prior+1)
  assert.equal(checks,confirmed)
  assert.equal(requests,0)
  assert.deepEqual(order,clean)
  console.log('Verified read-only mailing review, owner isolation, staff revocation and zero provider requests')
}
run().catch(error=>{ console.error(error); process.exitCode=1 })
