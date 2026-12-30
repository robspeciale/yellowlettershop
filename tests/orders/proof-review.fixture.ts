// Run separately to keep service and auth stubs local to this route test.
import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { NextRequest } from 'next/server'
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ProofDecision } from '@/components/orders/proof-decision'
import type { OrderSummary } from '@/lib/orders/order-summary'

function stub(name: string, exports: unknown) {
  const id = require.resolve(name)
  require.cache[id] = { id, filename: id, loaded: true, exports } as NodeModule
}

async function run() {
  global.fetch = async () => { throw Error('No network in this fixture') }
  const id = randomUUID()
  const owner = randomUUID()
  const charge = 'ch_private'
  let orderCharge: unknown = charge
  let attemptCharge: unknown = charge
  process.env.STRIPE_SECRET_KEY='sk_test_offline'
  const revision='a'.repeat(64)
  const metadata = {pricing_inputs:{quoteRevision:revision},
    order_state:{payment:{paymentIntentId:'pi_example',quoteRevision:revision,livemode:false}},
    attempt_id: randomUUID(), capture_before: '2098-01-01T04:00:00.000Z', proof_sha256: 'e'.repeat(64) }
  const row = { id, created_by: owner, total_cost:130, amount_authorized:130, metadata, status: 'submitted', payment_status: 'authorized',
    stripe_payment_intent_id: 'pi_example', proof_urls: [owner + '/proofs/order-' + id + '-' + metadata.proof_sha256 + '.pdf'] }
  let userId = owner
  let expiry = '2098-01-01T04:00:00+00:00'
  let decision: string | null = null
  let failure = false
  let offline = false
  let reads = 0
  const db = { from(table: string) {
    const filters: Record<string, unknown> = {}
    return {
      select(fields: string) {
        if (table === 'checkout_attempts') assert.match(fields, /\bcharge_id\b/)
        return this
      },
      eq(key: string, value: string) { filters[key] = value; return this },
      match(key: Record<string, unknown>) { Object.assign(filters, key); return this },
      single() {
        assert.equal(table, 'orders')
        assert.deepEqual(filters, { id, created_by: userId })
        return { data: userId === owner ? { ...row, metadata: { ...metadata, charge_id: orderCharge } } : null, error: null }
      },
      maybeSingle() {
        reads++
        assert.equal(table, 'checkout_attempts')
        assert.deepEqual(filters, { id: metadata.attempt_id, order_id: id, owner_id: owner, intent_id: row.stripe_payment_intent_id })
        if (offline) throw Error('Private error')
        return { data: { ...filters, amount_cents:13000, quote_revision:revision, capture_before: expiry, decision,
          decided_at:decision?new Date(Date.now()-60_000).toISOString():null, charge_id: attemptCharge }, error: failure ? Error('Private error') : null }
      },
    }
  } }
  stub('@/utils/supabase/server', { createClient: () => ({ auth: { getUser: () => ({ data: { user: { id: userId } } }) } }) })
  stub('@/utils/supabase/service', { createClient: () => db })
  const { GET } = await import('@/app/api/orders/[orderId]/route')
  const get = () => GET(new NextRequest('http://localhost/api/orders/' + id), {})
  async function read(expected?:OrderSummary['paymentReview']) {
    const response = await get()
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store')
    const body = await response.json()
    const { order } = body
    assert.equal(order.proofUrl, '/api/orders/' + id + '/proof?revision=' + metadata.proof_sha256)
    assert.ok(!JSON.stringify(body).includes(owner))
    assert.equal(order.proofRevision, metadata.proof_sha256)
    const json = JSON.stringify(body)
    for (const value of ['metadata', 'pi_example', metadata.attempt_id, metadata.capture_before, 'charge_id', charge, 'ch_other', 'Private error']) {
      assert.ok(!json.includes(value))
    }
    if (expected) assert.equal(order.paymentReview,expected)
    return order.proofApprovalDeadline
  }
  assert.equal(await read(), '2098-01-01T00:00:00.000Z')
  userId = randomUUID()
  assert.equal((await get()).status, 404)
  assert.equal(reads, 1)
  userId = owner
  for (attemptCharge of [null, 'ch_other']) assert.equal(await read(), null)
  assert.equal(reads, 3)
  for (orderCharge of [undefined, null, '', '   ', 'ch bad', ' ch_private', 123]) {
    attemptCharge = orderCharge
    assert.equal(await read(), null)
  }
  assert.equal(reads, 3)
  orderCharge = charge
  attemptCharge = charge
  failure = true
  assert.equal(await read(), null)
  failure = false
  offline = true
  const log = console.error
  const errors: unknown[][] = []
  try {
    console.error = (...args) => { errors.push(args) }
    assert.equal(await read(), null)
  } finally {
    console.error = log
  }
  assert.equal(errors.length, 1)
  assert.doesNotMatch(errors.flat().map(String).join(' '), /Private error/)
  offline = false
  decision = 'release'
  assert.equal(await read('release_pending'), null)
  decision = 'capture'
  assert.equal(await read('capture_interrupted'), null)
  Object.assign(row,{proof_approved_at:new Date().toISOString(),proof_approved_by:owner})
  assert.equal(await read(), '2098-01-01T00:00:00.000Z')
  expiry = '2098-01-01T05:00:00+00:00'
  assert.equal(await read(), null)
  row.payment_status = 'captured'
  assert.equal(await read(), undefined)
  assert.equal(reads, 10)
  console.log('Verified private proof cutoff')
  const examples: Record<string, OrderSummary> = JSON.parse(readFileSync(0, 'utf8'))
  const pages = Object.entries(examples).map(([key, order]) => [
    key, renderToStaticMarkup(createElement(ProofDecision,
      { order, proofReady: key !== 'loading', retry: async () => {} }, 'Review PDF')),
  ])
  console.log(JSON.stringify(Object.fromEntries(pages)))
}

run().catch(error => { console.error(error); process.exitCode = 1 })
