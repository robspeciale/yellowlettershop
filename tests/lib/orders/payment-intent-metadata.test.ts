import { describe, it } from 'mocha'
import { strict as assert } from 'assert'
import { calculatePricing, DEFAULT_PRICING } from '../../../lib/orders/pricing'
import { computeServerOrderTotal } from '../../../lib/orders/server-total'
import {
  attachOrderIdToPaymentIntent,
  buildPaymentIntentMetadata,
  serverPricingRecord,
} from '../../../lib/orders/payment-intent-metadata'

const USER = '11111111-1111-4111-8111-111111111111'

const browserOrderState = {
  // Things a browser could send that must NEVER reach Stripe metadata.
  email: 'customer@example.com',
  metadata: { userEmail: 'customer@example.com', note: '<script>x</script>' },
  pricing: { totalPrice: 0.01 },
  accuzipValidation: { deliverableRecords: 1200 },
  mailingOptions: {
    serviceLevel: 'full_service',
    mailPieceFormat: 'postcard_5x7',
    paperStock: 'premium_16pt',
    finish: 'gloss',
    postageType: 'first_class_forever',
    includePostage: true,
    userEmail: 'customer@example.com',
  },
}

function priced() {
  const r = computeServerOrderTotal(browserOrderState, DEFAULT_PRICING)
  assert.equal(r.ok, true)
  if (!r.ok) throw new Error('unreachable')
  return r
}

describe('PaymentIntent metadata (audit trail, no PII)', () => {
  it('contains only server-verified pricing inputs and the session user id', () => {
    const md = buildPaymentIntentMetadata(USER, priced())
    assert.deepEqual(Object.keys(md).sort(), [
      'finish',
      'mail_piece_format',
      'order_type',
      'paper_stock',
      'postage_included',
      'postage_type',
      'pricing_metadata_version',
      'record_count',
      'server_total_cents',
      'service_level',
      'user_id',
    ])
    assert.equal(md.user_id, USER)
    assert.equal(md.order_type, 'direct_mail')
    assert.equal(md.service_level, 'full_service')
    assert.equal(md.record_count, '1200')
    assert.equal(md.mail_piece_format, 'postcard_5x7')
    assert.equal(md.paper_stock, 'premium_16pt')
    assert.equal(md.finish, 'gloss')
    assert.equal(md.postage_type, 'first_class_forever')
    assert.equal(md.postage_included, 'true')
  })

  it('never carries an email or browser free text', () => {
    const blob = JSON.stringify(buildPaymentIntentMetadata(USER, priced()))
    assert.ok(!blob.includes('@'), 'no email address')
    assert.ok(!blob.includes('script'), 'no browser free text')
    assert.ok(!/email/i.test(blob))
  })

  it('lets an audit recompute the authorized total from metadata alone', () => {
    const md = buildPaymentIntentMetadata(USER, priced())
    const recomputed = calculatePricing(
      {
        serviceLevel: md.service_level as 'full_service',
        mailPieceFormat: md.mail_piece_format as 'postcard_5x7',
        paperStock: md.paper_stock as 'premium_16pt',
        finish: md.finish as 'gloss',
        postageType: md.postage_type as 'first_class_forever',
        includePostage: md.postage_included === 'true',
      },
      Number(md.record_count),
      DEFAULT_PRICING
    )
    assert.equal(String(Math.round(recomputed.total * 100)), md.server_total_cents)
  })

  it('rejects unknown option values instead of pricing them', () => {
    const r = computeServerOrderTotal(
      { ...browserOrderState, mailingOptions: { ...browserOrderState.mailingOptions, paperStock: 'free' } },
      DEFAULT_PRICING
    )
    assert.equal(r.ok, false)
  })

  it('order row record drops user_id but keeps the pricing inputs', () => {
    const rec = serverPricingRecord(USER, priced())
    assert.equal('user_id' in rec, false)
    assert.equal(rec.record_count, '1200')
  })
})

describe('attachOrderIdToPaymentIntent', () => {
  it('stamps order_id onto the PaymentIntent metadata (merge, not replace)', async () => {
    const calls: Array<{ id: string; params: { metadata: Record<string, string> } }> = []
    const fake = {
      paymentIntents: {
        update: async (id: string, params: { metadata: Record<string, string> }) => {
          calls.push({ id, params })
          return {}
        },
      },
    }
    const res = await attachOrderIdToPaymentIntent(fake, 'pi_test_123', 'order-abc')
    assert.deepEqual(res, { ok: true })
    assert.equal(calls.length, 1)
    assert.equal(calls[0].id, 'pi_test_123')
    assert.deepEqual(calls[0].params, { metadata: { order_id: 'order-abc' } })
  })

  it('never throws if Stripe is down (order is already saved)', async () => {
    const fake = {
      paymentIntents: {
        update: async () => {
          throw new Error('stripe unavailable')
        },
      },
    }
    const res = await attachOrderIdToPaymentIntent(fake, 'pi_test_123', 'order-abc')
    assert.deepEqual(res, { ok: false, error: 'stripe unavailable' })
  })
})
