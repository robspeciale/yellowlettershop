import { describe, it } from 'mocha'
import { strict as assert } from 'assert'
import { checkoutPaymentError, evaluateTrustedCheckout } from '../../../lib/orders/trusted-checkout'
import { stripeCheckoutMetadata } from '../../../lib/payments/intent-metadata'
import { DEFAULT_PRICING } from '../../../lib/orders/pricing'
import { resolveProofInputs } from '../../../lib/orders/proof-inputs'
import { mapJobType } from '../../../lib/fulfillment/redstone-core'
import { productionIssue, type PrintProduct } from '../../../lib/orders/production-check'
import { randomUUID } from 'node:crypto'
import { checkoutPin } from '../../../lib/payments/checkout-pin'
import { matchesAttempt } from '../../../lib/payments/checkout-attempt'
import { canDispatch } from '../../../lib/fulfillment/dispatch-core'

// Pure validation tests supply historical example prices independently of the closed catalog.
const exampleRates = { forProduct: () => DEFAULT_PRICING }
const id = '12345678-1234-4234-8234-1234567890ab'
const rows = Array.from({ length: 12 }, (_, i) => ({
  first_name: 'Reader' + i, is_deliverable: true, standardized_address: {
    address_line_1: '100 Example Road', city: 'Test City', state: 'NY', zip: '10001',
  }
}))
const job = { id, user_id: 'owner', status: 'completed', deliverable_count: 12, total_records: 12,
  column_mapping: { validationMode: 'live', mailingListId: 'list' }, validated_records: rows }
const design = { formatId: 'postcard_4x6', orientation: 'landscape', pages: { front: [], back: [] } }
const mailing = {
  paperStock: 'standard_14pt', finish: 'matte',
  shippingAddress: { address_line_1: '100 Example Street', city: 'Boston', state: 'MA', zip_code: '02108' },
  serviceLevel: 'full_service', mailPieceFormat: 'postcard_4x6', includePostage: true, postageType: 'first_class_forever' }
const state = {
  pricing: { totalPrice: 0.5 }, listData: { selectedListId: 'list' },
  design: { designId: 'design', designJson: design }, mailingOptions: mailing,
  accuzipValidation: { orderId: id, deliverableRecords: 10 },
  fulfillmentRecipients: [{ first_name: 'untrusted' }],
}
function quote() {
  const value = evaluateTrustedCheckout(job, 'owner', state, design, 'live', exampleRates)
  if (!value.ok) throw new Error(value.error)
  return value
}

function preview(snapshot: ReturnType<typeof quote>['snapshot']) {
  const { design, contactCard } = snapshot.designAndContent
  assert.strictEqual(contactCard, undefined)
  assert.ok(!('manualRecords' in snapshot.listData))
  return resolveProofInputs({ designAndContent: { design, contactCard }, fulfillmentRecipients: snapshot.fulfillmentRecipients })
}

describe('trusted checkout', () => {
  it('uses all twelve verified recipients even when preview and browser totals differ', () => {
    const q = quote()
    assert.equal(q.amountCents, 1416)
    assert.equal(q.snapshot.fulfillmentRecipients.length, 12)
    assert.equal(q.pricing.recordCount, 12)
    assert.equal(preview(q.snapshot).recipient.firstName, 'Reader0')
  })
  it('cannot infer printing choices from a partial draft or a malformed saved design', () => {
    for (const change of [{ paperStock: undefined }, { finish: undefined }]) {
      const legacy = { ...state, mailingOptions: { ...mailing, ...change } }
      assert.equal(evaluateTrustedCheckout(job, 'owner', legacy, design, 'live', exampleRates).ok, false)
    }
    for (const difference of [{ orientation: 'sideways' }, { designId: 'elsewhere' },
      { pages: { front: [] } }, { elements: [], pages: design.pages }]) {
      const bad = { ...design, ...difference }
      const partial = { ...state, design: { ...state.design, designJson: bad } }
      assert.equal(evaluateTrustedCheckout(job, 'owner', partial, bad, 'live', exampleRates).ok, false)
    }
  })
  it('rejects incomplete, unowned, stale and simulated records', () => {
    for (const patch of [{ user_id: 'other' }, { status: 'pending' }, { total_records: 11 },
      { deliverable_count: 10 }, { validated_records: rows.slice(0, 10) }, { column_mapping: null },
      { column_mapping: { validationMode: 'skipped_dev', mailingListId: 'list' } }]) {
      assert.equal(evaluateTrustedCheckout({ ...job, ...patch }, 'owner', state, design, 'live', exampleRates).ok, false)
    }
  })
  it('uses only deliverable records and previews the first eligible recipient', () => {
    const validated_records = [{ ...rows[0], is_deliverable: false }, ...rows.slice(1)]
    const q = evaluateTrustedCheckout({ ...job, deliverable_count: 11, validated_records }, 'owner', state, design, 'live', exampleRates)
    assert(q.ok)
    assert.equal(q.amountCents, 1298)
    assert.equal(preview(q.snapshot).recipient.firstName, 'Reader1')
  })
  it('prevents postage removal, substitution of a list, and changed artwork', () => {
    for (const patch of [{ mailingOptions: { ...mailing, includePostage: false } },
      { listData: { selectedListId: 'different' } }, { design: { designJson: { ...design, other: true } } },
      { mailingOptions: { ...mailing, mailPieceFormat: 'letter_8_5x11' } }]) {
      assert.equal(evaluateTrustedCheckout(job, 'owner', { ...state, ...patch }, design, 'live', exampleRates).ok, false)
    }
  })
  it('requires an explicit matching rate for large postcards and passes the right dimensions', () => {
    for (const size of ['postcard_6x9','postcard_6x11']) {
      const art = { ...design, formatId: size }
      const input = { ...state, design: { ...state.design, designJson: art },
        mailingOptions: { ...mailing, mailPieceFormat: size } }
      assert.equal(evaluateTrustedCheckout(job, 'owner', input, art, 'live', exampleRates).ok, false)
      const priced = evaluateTrustedCheckout(job, 'owner', input, art, 'live',
        { forProduct: () => ({ ...DEFAULT_PRICING, printing: { [size]: 100 } }) })
      assert(priced.ok)
      assert.equal(priced.amountCents, 2076)
      assert.equal(mapJobType(size).postcardW, size.split('x')[1])
    }
  })
  it('requires the exact quote, amount in cents, owner, currency and manual capture', () => {
    const q = quote()
    const metadata = stripeCheckoutMetadata('owner', q.pricingInputs)
    const pi = { amount: 1416, currency: 'usd', capture_method: 'manual', metadata }
    assert.equal(checkoutPaymentError(pi, q, 'owner'), null)
    for (const patch of [{ amount: 1415 }, { currency: 'eur' }, { capture_method: 'automatic' },
      { metadata: { ...metadata, user_id: 'other' } }, { metadata: { ...metadata, order_id: 'already' } },
      { metadata: { ...metadata, quote_revision: 'changed' } }]) {
      assert(checkoutPaymentError({ ...pi, ...patch }, q, 'owner'))
    }
    const altered = evaluateTrustedCheckout(job, 'owner', { ...state, contactCard: { id: 'other' } }, design, 'live', exampleRates)
    assert(altered.ok)
    assert(checkoutPaymentError(pi, altered, 'owner'))
  })
  it('blocks vendor delivery of orders paid with test cards', () => {
    assert.equal(canDispatch({ id, status: 'processing', payment_status: 'captured',
      metadata: { order_state: { payment: { livemode: false } } } }).ok, false)
  })
})

const product: PrintProduct = { format: 'postcard_4x6', vendor: 'fake', channel: 'email',
  printerInstructions: 'Synthetic non-gloss sample',
  revision: 'synthetic', stock: 'standard_14pt', finish: 'matte', postage: 'first_class_forever',
  orientation: 'landscape', minimum: 1, maximum: 100 }

describe('Production checks before payment', () => {
  it('rejects unsupported, mismatched and personalized batches but keeps verified single pieces', () => {
    const art = { ...design, orientation: 'landscape', pages: { front: [{ id: 'text', x: 100, y: 100, width: 120, height: 50, type: 'text', fontSize: 12, content: 'Hi' }], back: [] } }
    const revised = { ...state, design: { ...state.design, designJson: art } }
    const q = evaluateTrustedCheckout(job, 'owner', revised, art, 'live', exampleRates)
    assert.ok(q.ok)
    assert.ok(productionIssue(q))
    assert.ok(productionIssue(q, { ...product, finish: 'gloss' }))
    assert.ok(productionIssue(q, { ...product, printerInstructions: ' ' }))
    assert.equal(productionIssue(q, product), null)
    art.pages.front[0].content = 'Hello {{first_name}}'
    assert.match(productionIssue(q, product)!, /personalizes/)
    q.recordCount = 1
    assert.ok(productionIssue(q, product))
    q.snapshot.fulfillmentRecipients = q.snapshot.fulfillmentRecipients.slice(0, 1)
    assert.ok(productionIssue(q, product), 'one recipient does not qualify a personalized design as static')
    art.pages.front[0].content = 'Static'
    assert.equal(productionIssue(q, product), null)
  })
  it('requires one matching owner, draft, amount, revision and unspent intent', () => {
    const priced = quote()
    const clock = Date.now()
    const q = { ...priced, review: {
      draftRevision: new Date(clock - 2000).toISOString(), previewId: randomUUID(),
      approvedAt: new Date(clock - 1000).toISOString(), expiresAt: new Date(clock + 900000).toISOString(),
      amountCents: priced.amountCents, pdfHash: 'a'.repeat(64),
    } }
    const row = { id, owner_id: 'owner', draft_id: 'draft', quote_revision: q.quoteRevision,
      ...checkoutPin(q), pending_draft_id: 'draft',
      amount_cents: q.amountCents, intent_id: 'pi_local', order_id: null, decision: null, created_at: '',
      capture_before: null, charge_id: null }
    assert.equal(matchesAttempt(row, 'owner', 'draft', q, 'pi_local'), true)
    const oldRow = { ...row }
    Reflect.deleteProperty(oldRow, 'charge_id')
    assert.equal(matchesAttempt(oldRow, 'owner', 'draft', q, 'pi_local'), false)
    const hold = { capture_before: '2026-12-20T00:00:00Z', charge_id: 'ch_local' }
    assert.equal(matchesAttempt({ ...row, ...hold }, 'owner', 'draft', q, 'pi_local'), true)
    for (const malformed of [{ capture_before: hold.capture_before }, { charge_id: hold.charge_id },
      { ...hold, capture_before: 'invalid' }, { ...hold, charge_id: ' ' }]) {
      assert.equal(matchesAttempt({ ...row, ...malformed }, 'owner', 'draft', q, 'pi_local'), false)
    }
    for (const patch of [{ owner_id: 'other' }, { draft_id: 'other' }, { quote_revision: 'old' },
      { amount_cents: 1 }, { intent_id: 'other' }, { order_id: 'ordered' }, { decision: 'release' }]) {
      assert.equal(matchesAttempt({ ...row, ...patch }, 'owner', 'draft', q, 'pi_local'), false)
    }
  })
  it('keeps the original count and payable count separate after exclusions', () => {
    const result = evaluateTrustedCheckout({ ...job, deliverable_count: 11,
      validated_records: [...rows.slice(1), { is_deliverable: false }] }, 'owner', state, design, 'live', exampleRates)
    assert.ok(result.ok)
    assert.equal(result.snapshot.listData.totalRecords, 12)
    assert.equal(result.recordCount, 11)
    assert.ok(evaluateTrustedCheckout({ ...job, deliverable_count: 11,
      validated_records: [...rows.slice(1), { is_deliverable: false }] }, 'owner', result.snapshot, design, 'live', exampleRates).ok)
  })
})
