import { describe, it, beforeEach, afterEach } from 'mocha'
import { strict as assert } from 'node:assert'
import type { SupabaseClient } from '@supabase/supabase-js'
import type Stripe from 'stripe'
import { refundPayment, reserveDecision, verifiedIntent, verifyHandoffPayment, deadline, providerMode } from '../../lib/payments/order-payment'
import { processWebhookEvent } from '../../lib/payments/reconcile'
import { beforeProofDeadline, proofDeadline } from '@/lib/payments/proof-deadline'

type Row = Record<string, unknown>

function setup() {
  const payment = { paymentIntentId: 'pi_local', quoteRevision: 'quote', livemode: false }
  const order = { proof_approved_by:'owner' as string|null,
    proof_approved_at:new Date(Date.now()-30_000).toISOString() as string|null,
    id: 'order', created_by: 'owner', status: 'processing', stripe_payment_intent_id: 'pi_local',
    total_cost: 10, amount_authorized: 10, amount_captured: 10, amount_refunded: 0, payment_status: 'captured',
    metadata: { attempt_id: 'attempt', capture_before: '', charge_id: 'ch_local',
      pricing_inputs: { quoteRevision: 'quote' }, order_state: { payment } } }
  const charge = { id: 'ch_local', customer: 'buyer', amount: 1000, amount_captured: 1000, amount_refunded: 0,
    captured: true, currency: 'usd', payment_intent: 'pi_local', disputed: false,
    payment_method_details: { card: { capture_before: Math.floor(Date.now()/1000) + 86400 } } }
  const pi = { id: 'pi_local', amount: 1000, amount_received: 1000, amount_capturable: 1000, customer: 'buyer',
    currency: 'usd', status: 'succeeded', capture_method: 'manual', livemode: false, latest_charge: charge,
    metadata: { user_id: 'owner', quote_revision: 'quote', attempt_id: 'attempt' } }
  order.metadata.capture_before = new Date(charge.payment_method_details.card.capture_before * 1000).toISOString()
  const attempt = { id: 'attempt', order_id: 'order', intent_id: 'pi_local', owner_id: 'owner', charge_id: charge.id,
    quote_revision: 'quote', amount_cents: 1000, capture_before: order.metadata.capture_before, decision: 'capture',
    decided_at:new Date(Date.now()-60_000).toISOString() }
  const tables: Record<string, Row[]> = {
    orders: [order], user_profiles: [{ user_id: 'owner', stripe_customer_id: 'buyer' }],
    refund_operations: [], checkout_attempts: [attempt], webhook_events: [],
  }
  const calls: string[] = []
  const refunds: Row[] = []
  const faults = { fail: '', status: 'pending', lost: false, overlap:false, missingCount:false }
  const db = { from(name: string) {
    const filters: Row = {}
    const rows = tables[name]
    let patch: Row | undefined
    let insertion: Row | undefined
    async function read() {
      if (faults.fail === name) return { error: true, data: null }
      if (insertion) {
        const value = { status: 'reserved', ...insertion }
        rows.push(value)
        if (faults.overlap && name==='refund_operations') rows.push({...value,id:'another-reservation'})
        return { data: value }
      }
      const data = rows.find(row => Object.entries(filters).every(([k,v]) => (row[k] ?? null) === v))
      if (data && patch) Object.assign(data, patch)
      return { data }
    }
    return {
      select() { return this },
      match(keys: Row) { Object.assign(filters, keys); return this },
      eq(k: string,v: unknown) { filters[k] = v; return this },
      is(k: string,v: unknown) { filters[k] = v; return this },
      update(next: Row) { patch = next; return this },
      insert(value: Row) { insertion = value; return this },
      async upsert(value: Row) {
        if (faults.fail === name) return { error: true }
        if (!rows.some(r => r.stripe_event_id === value.stripe_event_id)) rows.push({ ...value, id: rows.length + 1 })
        return {}
      },
      then(resolve:(value:unknown)=>void) {
        assert.equal(name,'refund_operations')
        const data=rows.filter(row=>Object.entries(filters).every(([k,v])=>row[k]===v))
        return resolve({data,count:faults.missingCount?null:data.length,error:faults.fail===name})
      },
      single: read, maybeSingle: read,
    }
  } } as unknown as SupabaseClient
  const api = {
    paymentIntents: { async retrieve() {
      calls.push('retrieve')
      if (faults.fail === 'retrieve') throw new Error('unavailable')
      return pi
    } },
    refunds: {
      async create(input: Row, options: Row) {
        calls.push('refund')
        assert.equal(options.idempotencyKey, 'refund:operation')
        assert.equal(input.reason, undefined)
        const result = { ...input, id: 're_local', status: faults.status, payment_intent: pi.id, currency: 'usd' }
        refunds.push(result)
        if (faults.lost) throw new Error('Lost reply')
        return result
      },
      list() { return refunds },
    },
  } as unknown as Stripe
  const request = { operationId: 'operation', amount: 300, expectedRefundedCents:0, paymentIntentId: pi.id, reason: 'internal note' }
  const submit = () => refundPayment(db, api, 'staff', order.id, request)
  const event = (type: string, obj: unknown = pi) => processWebhookEvent(db, api, {
    id: 'evt_' + type, type, data: { object: obj }, livemode: false,
  } as Stripe.Event)
  const decide = (action: 'capture' | 'release') => reserveDecision(db, order, pi as unknown as Stripe.PaymentIntent, action)
  return { db, api, submit, order, pi, charge, request, event, calls, refunds, faults, tables, decide }
}

describe('Order-specific payments with simulated Stripe', () => {
  let key: string | undefined
  beforeEach(() => { key = process.env.STRIPE_SECRET_KEY; process.env.STRIPE_SECRET_KEY = 'sk_test_simulated' })
  afterEach(() => {
    if (key === undefined) delete process.env.STRIPE_SECRET_KEY
    else process.env.STRIPE_SECRET_KEY = key
  })
  it('rejects mismatched intent IDs before any provider call', async () => {
    const f = setup()
    f.request.paymentIntentId = 'other'
    await assert.rejects(f.submit)
    await assert.rejects(verifiedIntent(f.db, f.api, f.order, 'other'))
    assert.deepEqual(f.calls, [])
    assert.equal(providerMode(true), false)
  })
  it('blocks refunds and retains unapplied events when the original charge ID is missing or invalid', async () => {
    for (const chargeId of [undefined, null, '', '   ', 123, ' ch_local']) {
      const f = setup()
      Object.assign(f.order.metadata, { charge_id: chargeId })
      await assert.rejects(f.submit, /Payment requires reconciliation/)
      await assert.rejects(f.event('payment_intent.succeeded'), /Payment requires reconciliation/)
      await assert.rejects(verifyHandoffPayment(f.db, f.api, f.order), /Payment requires reconciliation/)
      assert.deepEqual(f.calls, [])
      assert.deepEqual(f.tables.refund_operations, [])
      assert.equal(f.tables.webhook_events.length, 1)
      assert.ok(!f.tables.webhook_events[0].processed_at)
      f.order.metadata.charge_id = f.charge.id
      await f.event('payment_intent.succeeded')
      assert.ok(f.tables.webhook_events[0].processed_at)
      assert.deepEqual(f.calls, ['retrieve'])
    }
  })
  it('closes at the exact four-hour boundary and refuses unknown or invalid times', () => {
    const expiry = '2026-12-16T02:30:00.000Z'
    const cutoff = '2026-12-15T22:30:00.000Z'
    assert.equal(proofDeadline(expiry), cutoff)
    assert.equal(proofDeadline('2026-12-16T02:30:00+00:00'), cutoff)
    assert.equal(beforeProofDeadline(expiry, Date.parse(cutoff) - 1), true)
    assert.equal(beforeProofDeadline(expiry, Date.parse(cutoff)), false)
    assert.equal(beforeProofDeadline(expiry, Date.parse(cutoff) + 1), false)
    for (const value of [undefined, '', 'invalid', 0, '2026-12-16', '2026-02-30T15:00:00Z']) {
      assert.equal(proofDeadline(value), null)
      assert.equal(beforeProofDeadline(value), false)
    }
  })
  function resetDecision(f:ReturnType<typeof setup>) {
    Object.assign(f.tables.checkout_attempts[0],{decision:null,decided_at:null})
    Object.assign(f.order,{proof_approved_by:null,proof_approved_at:null,amount_captured:null,payment_status:'authorized',status:'submitted'})
    Object.assign(f.charge,{captured:false,amount_captured:0})
    f.pi.amount_received=0
  }
  it('holds new and repeated captures at cutoff but reconciles an earlier confirmed capture', async () => {
    const f = setup()
    const seconds = Math.floor(Date.now()/1000) + 4 * 3600
    f.charge.payment_method_details.card.capture_before = seconds
    f.tables.checkout_attempts[0].capture_before = f.order.metadata.capture_before = new Date(seconds * 1000).toISOString()
    await f.decide('capture')
    f.pi.status = 'requires_capture'
    Object.assign(f.charge, { captured: false, amount_captured: 0 })
    await assert.rejects(f.decide('capture'))
    resetDecision(f)
    await assert.rejects(f.decide('capture'))
    await f.decide('release')
  })
  it('requires the original complete decision without reserving a new one at handoff',async()=>{
    for(const change of [
      {decision:null,decided_at:null},{decision:'release'},{decided_at:null},
      {decided_at:new Date().toISOString()},{capture_before:new Date().toISOString()},
    ]){
      const f=setup()
      Object.assign(f.tables.checkout_attempts[0],change)
      const before=structuredClone(f.tables.checkout_attempts)
      await assert.rejects(verifyHandoffPayment(f.db,f.api,f.order))
      assert.deepEqual(f.tables.checkout_attempts,before)
    }
    const f=setup()
    resetDecision(f)
    f.pi.status='requires_capture'
    Object.assign(f.order,{amount_captured:10,payment_status:'captured'})
    await assert.rejects(verifyHandoffPayment(f.db,f.api,f.order))
    assert.equal(f.tables.checkout_attempts[0].decision,null)
  })

  it('rechecks the exact captured charge before printing, even before a webhook arrives', async () => {
    const f = setup()
    const verify = () => verifyHandoffPayment(f.db, f.api, f.order)
    await verify()
    for (const patch of [{ disputed: true }, { amount_refunded: 1 }, { captured: false },
      { amount_captured: 0 }, { id: 'replacement' }]) {
      const original = { ...f.charge }
      Object.assign(f.charge, patch)
      await assert.rejects(verify)
      Object.assign(f.charge, original)
    }
    f.order.metadata.charge_id = ''
    await assert.rejects(verify)
    f.order.metadata.charge_id = f.charge.id
    f.tables.checkout_attempts[0].id = 'different'
    await assert.rejects(verify)
    assert.deepEqual(f.calls, Array(6).fill('retrieve'))
    f.tables.checkout_attempts[0].id = 'attempt'
    f.faults.fail = 'retrieve'
    await assert.rejects(verify, /unavailable/)
  })
  it('holds printer handoff while refund confirmation is uncertain or incomplete', async () => {
    for (const scenario of ['lost','pending','reserved','missing count','read error','failed','canceled','missing receipt']) {
      const f = setup()
      if (scenario==='missing count') f.faults.missingCount=true
      else if (scenario==='read error') f.faults.fail='refund_operations'
      else if (scenario==='lost') {
        f.faults.lost=true
        await assert.rejects(f.submit,/Lost reply/)
      } else {
        f.tables.refund_operations.push({
          id:'prior', order_id:f.order.id, intent_id:f.pi.id, amount_cents:300,
          status:scenario==='missing receipt' ? 'failed' : scenario,
          provider_id:['missing receipt','reserved'].includes(scenario) ? null : 're_prior',
        })
      }
      const before=f.calls.length
      const check=()=>verifyHandoffPayment(f.db,f.api,f.order)
      if (['failed','canceled'].includes(scenario)) await check()
      else {
        await assert.rejects(check,/Payment requires reconciliation/,scenario)
        assert.equal(f.calls.length,before)
      }
    }
  })
  it('rechecks the refund history when a reservation arrives during charge lookup',async()=>{
    const f=setup()
    const get=f.api.paymentIntents.retrieve
    f.api.paymentIntents.retrieve=(async (...args:Parameters<typeof get>)=>{
      f.tables.refund_operations.push({id:'late',order_id:f.order.id,intent_id:f.pi.id,
        amount_cents:100,status:'reserved',provider_id:null})
      return get(...args)
    }) as typeof get
    await assert.rejects(verifyHandoffPayment(f.db,f.api,f.order),/Payment requires reconciliation/)
    assert.deepEqual(f.calls,['retrieve'])
  })
  it('does not acknowledge a replay as completed without the original provider receipt',async()=>{
    for(const status of ['failed','canceled','succeeded','pending']) {
      const f=setup()
      f.faults.status=status
      await f.submit()
      f.tables.refund_operations[0].provider_id=null
      await assert.rejects(f.submit)
      assert.equal(f.refunds.length,1)
    }
  })
  it('stops an inconsistent local attempt before provider lookup and rejects another provider attempt', async () => {
    for (const change of [{ id: 'other' }, { owner_id: 'other' }, { quote_revision: 'stale' },
      { order_id: 'other' }, { amount_cents: 999 }, { intent_id: 'other' }, { decision: 'release' },
      { charge_id: null }, { charge_id: 'ch_replaced' }]) {
      const f = setup()
      Object.assign(f.tables.checkout_attempts[0], change)
      await assert.rejects(f.submit)
      assert.deepEqual(f.calls, [])
    }
    const f = setup()
    f.pi.metadata.attempt_id = 'other'
    await assert.rejects(f.submit)
    assert.deepEqual(f.calls, ['retrieve'])
  })
  it('rejects a wrong customer, amount, quote, disputed charge or excess refund', async () => {
    for (const key of ['customer','amount','revision','dispute','excess','charge']) {
      const f = setup()
      if (key === 'customer') f.pi.customer = 'other'
      if (key === 'amount') f.pi.amount = 999
      if (key === 'revision') f.pi.metadata.quote_revision = 'old'
      if (key === 'dispute') f.charge.disputed = true
      if (key === 'excess') f.request.amount = 1001
      if (key === 'charge') f.charge.id = 'ch_different'
      await assert.rejects(f.submit)
      assert.ok(!f.calls.includes('refund'))
    }
  })
  it('keeps exactly one proof decision and rejects an expired hold', async () => {
    const f = setup()
    f.pi.status = 'requires_capture'
    f.charge.captured = false
    f.charge.amount_captured = 0
    resetDecision(f)
    await f.decide('capture')
    await assert.rejects(f.decide('capture'))
    await assert.rejects(f.decide('release'))
    f.order.proof_approved_by=f.order.created_by
    f.order.proof_approved_at=new Date().toISOString()
    await f.decide('capture')
    await assert.rejects(f.decide('release'))
    f.charge.payment_method_details.card.capture_before = 1
    await assert.rejects(f.decide('capture'))
  })
  it('stops a recovered capture if the original charge has changed, been refunded or disputed', async () => {
    for (const change of [{ customer: 'other' }, { payment_intent: 'other' }, { currency: 'eur' },
      { amount: 999 }, { amount_captured: 999 }, { amount_refunded: 1 }, { captured: false }, { disputed: true }]) {
      const f = setup()
      Object.assign(f.charge, change)
      await assert.rejects(f.decide('capture'))
    }
    await setup().decide('capture')
  })
  it('keeps cancellation distinct from capture after Stripe already released the hold', async () => {
    const f = setup()
    f.pi.status = 'canceled'
    resetDecision(f)
    await f.decide('release')
    await f.decide('release')
    assert.equal(f.tables.checkout_attempts[0].decision, 'release')
    await assert.rejects(f.decide('capture'))
  })
  it('only trusts a valid cutoff on a matching uncaptured card charge', () => {
    const f = setup()
    const expires = () => deadline(f.pi as unknown as Stripe.PaymentIntent)
    assert.equal(expires(), null)
    f.pi.status = 'requires_capture'
    f.charge.captured = false
    f.charge.amount_captured = 0
    assert.equal(expires(), f.order.metadata.capture_before)
    for (const cutoff of [0, -1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER]) {
      f.charge.payment_method_details.card.capture_before = cutoff
      assert.equal(expires(), null)
    }
  })
  it('keeps staff notes local and records a pending, failed or successful refund once', async () => {
    for (const status of ['pending','failed','succeeded']) {
      const f = setup()
      f.faults.status = status
      assert.equal(await f.submit(), status)
      assert.equal(await f.submit(), status)
      assert.equal(f.tables.refund_operations[0].staff_note, 'internal note')
      assert.equal(f.tables.refund_operations[0].provider_id, 're_local')
      assert.deepEqual(f.calls, ['retrieve','refund'])
    }
  })
  it('keeps a lost reply reserved until a matching event arrives', async () => {
    const f = setup()
    f.faults.lost = true
    await assert.rejects(f.submit)
    assert.equal(await f.submit(), 'reserved')
    await f.event('refund.updated', f.refunds[0])
    assert.equal(f.tables.refund_operations[0].status, 'pending')
    assert.ok(f.tables.webhook_events[0].processed_at)
    assert.equal(f.refunds.length, 1)
  })
  it('blocks a fresh partial refund across a lost reply, new viewer or unconfirmed receipt',async()=>{
    for (const lost of [true,false]) {
      const f=setup()
      f.faults.lost=lost
      if (lost) await assert.rejects(f.submit)
      else assert.equal(await f.submit(),'pending')
      const request={...f.request,operationId:'fresh'}
      await assert.rejects(refundPayment(f.db,f.api,'other',f.order.id,request))
      assert.equal(f.refunds.length,1)
      assert.equal(f.tables.refund_operations.length,1)
    }
  })
  it('holds conflicting reservations and incomplete history without spending',async()=>{
    for (const failure of ['overlap','missingCount'] as const) {
      const f=setup()
      f.faults[failure]=true
      await assert.rejects(f.submit)
      assert.equal(f.refunds.length,0)
      assert.equal(f.tables.refund_operations.length,failure==='overlap' ? 2 : 0)
      if (failure==='overlap') assert.equal(await f.submit(),'reserved')
    }
    const f=setup()
    const two=await Promise.allSettled([f.submit(),refundPayment(f.db,f.api,'other',f.order.id,
      {...f.request,operationId:'competing'})])
    assert.equal(two.filter(r=>r.status==='rejected').length,2)
    assert.equal(f.refunds.length,0)
  })
  it('requires a fresh balance and a complete matched history after a confirmed partial refund',async()=>{
    const f=setup()
    f.order.amount_refunded=3
    f.charge.amount_refunded=300
    await assert.rejects(f.submit)
    f.request.expectedRefundedCents=300
    await assert.rejects(f.submit)
    assert.deepEqual(f.calls,[])
    f.tables.refund_operations.push({id:'earlier',order_id:f.order.id,intent_id:f.pi.id,
      status:'succeeded',amount_cents:300,provider_id:'re_earlier'})
    f.request.amount=701
    await assert.rejects(f.submit)
    f.request.amount=700
    assert.equal(await f.submit(),'pending')
    assert.equal(f.refunds.length,1)
  })
  it('leaves disputes and missing orders pending and never acknowledges a failed receipt', async () => {
    const f = setup()
    f.faults.fail = 'webhook_events'
    await assert.rejects(f.event('payment_intent.succeeded'))
    f.faults.fail = ''
    await assert.rejects(f.event('charge.dispute.created'))
    f.tables.orders = []
    await assert.rejects(f.event('payment_intent.succeeded'))
    assert.equal(f.tables.webhook_events.length, 2)
    assert.ok(f.tables.webhook_events.every(row => !row.processed_at))
  })
  it('keeps a conflicting notification pending before saving a recovered authorization', async () => {
    for (const latest_charge of ['ch_other', { id: 'ch_other' }, null]) {
      const f = setup()
      f.tables.orders = []
      const attempt = f.tables.checkout_attempts[0]
      Object.assign(attempt, { draft_id: 'draft', intent_id: null, order_id: null, decision: null,
        capture_before: null, charge_id: null })
      f.pi.status = 'requires_capture'
      Object.assign(f.charge, { captured: false, amount_captured: 0 })
      const receive = (charge: unknown) => f.event('payment_intent.amount_capturable_updated',
        { ...f.pi, latest_charge: charge })
      await assert.rejects(receive(latest_charge))
      assert.equal(attempt.intent_id, null)
      assert.equal(attempt.capture_before, null)
      assert.equal(attempt.charge_id, null)
      assert.ok(!f.tables.webhook_events[0].processed_at)
      assert.deepEqual(f.calls, ['retrieve'])
    }
  })
  it('restores a lost authorization with its deadline and leaves the event pending for order submission', async () => {
    const f = setup()
    f.tables.orders = []
    const attempt = f.tables.checkout_attempts[0]
    Object.assign(attempt, { draft_id: 'draft', intent_id: null, order_id: null, decision: null, capture_before: null, charge_id: null })
    f.pi.status = 'requires_capture'
    f.charge.captured = false
    f.charge.amount_captured = 0
    const retry = () => f.event('payment_intent.amount_capturable_updated', { ...f.pi, latest_charge: f.charge.id })
    f.pi.customer = 'wrong'
    await assert.rejects(retry)
    assert.deepEqual(f.calls, [])
    assert.equal(attempt.intent_id, null)
    f.pi.customer = 'buyer'
    await assert.rejects(retry)
    assert.equal(attempt.intent_id, f.pi.id)
    assert.equal(attempt.capture_before, f.order.metadata.capture_before)
    assert.equal(attempt.charge_id, f.charge.id)
    f.charge.id = 'ch_changed'
    await assert.rejects(retry)
    assert.equal(attempt.charge_id, 'ch_local')
    f.charge.id = 'ch_local'
    f.charge.payment_method_details.card.capture_before += 600
    await assert.rejects(retry)
    assert.equal(attempt.capture_before, f.order.metadata.capture_before)
    assert.equal(f.tables.webhook_events.length, 1)
    assert.ok(!f.tables.webhook_events[0].processed_at)
  })
  it('replays a delayed capture without reversing a completed refund', async () => {
    const f = setup()
    f.charge.amount_refunded = 1000
    f.order.amount_refunded = 10
    f.order.payment_status = 'refunded'
    await f.event('payment_intent.succeeded')
    await f.event('payment_intent.succeeded')
    assert.equal(f.order.payment_status, 'refunded')
    assert.deepEqual(f.calls, ['retrieve'])
  })
})
