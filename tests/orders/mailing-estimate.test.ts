import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { describe, it } from 'mocha'
import { checkedEstimate, estimateInputs, estimateRequestSchema, type EstimateRequest } from '@/lib/orders/mailing-estimate'
import { calculatePricing, type PricingConfig } from '@/lib/orders/pricing'
import type { OrderState } from '@/types/orders'

function estimate(recordCount = 250, percentage = 7) {
  const request: EstimateRequest = {
    recordCount, orientation: 'landscape', requestId: randomUUID(),
    mailingOptions: { mailPieceFormat: 'postcard_4x6', serviceLevel: 'full_service',
      paperStock: 'premium_16pt', finish: 'gloss', postageType: 'standard', includePostage: true },
  }
  const config: PricingConfig = {
    printing: { postcard_4x6: 45 }, paperStock: { premium_16pt: 3 }, finish: { gloss: 1 },
    shipping: { full_service: { base: 0, perPiece: 0 } }, postage: { standard: 37 },
    volumeDiscounts: [{ minQuantity: 250, maxQuantity: 500, percentage }],
  }
  const price = calculatePricing(request.mailingOptions, recordCount, config)
  const reply = { ...price, requestId: request.requestId, selection: { ...request.mailingOptions, orientation: request.orientation } }
  return { request, reply }
}

describe('Current mailing estimate', () => {
  it('reconciles the actual integer-cent response including a zero tier, fractional unit totals and discount bounds', () => {
    for (const count of [250, 251, 499, 500, 501]) {
      for (const percentage of [0, 7, 100]) {
        const { request, reply } = estimate(count, percentage)
        const response = checkedEstimate(JSON.parse(JSON.stringify(reply)), request)
        assert.equal(response?.total, reply.total)
        assert.equal(response?.discount, reply.discount)
        assert.equal(response?.pricePerPiece, reply.total / count)
      }
    }
  })

  it('rejects mismatched selections, replayed replies, partial responses and inconsistent money', () => {
    const { request, reply } = estimate()
    const changed = (partial: object) => ({ ...reply, ...partial })
    const details = reply.breakdown.printingDetails
    const tier = reply.breakdown.volumeDiscount!
    for (const bad of [null, {}, [], 'no price', changed({ requestId: randomUUID() }), changed({ recordCount: 251 }),
      changed({ error: 'Unavailable' }), changed({ approval: true }),
      ...['mailPieceFormat', 'postageType', 'orientation', 'includePostage', 'finish', 'paperStock'].map(field =>
        changed({ selection: { ...reply.selection, [field]: undefined } })),
      ...[{ finish: 'matte' }, { paperStock: 'standard_14pt' }, { orientation: 'portrait' }, { postageType: 'first_class_discounted' },
        { mailPieceFormat: 'postcard_6x9' }].map(fields => changed({ selection: { ...reply.selection, ...fields } })),
      ...[0, null, -1, NaN, Infinity, '12', 0.123, 200.01].map(total => changed({ total })),
      changed({ discount: 0.01 }), changed({ printing: 100 }), changed({ postage: null }), changed({ shipping: 1 }),
      changed({ pricePerPiece: reply.pricePerPiece + 0.01 }), changed({ breakdown: undefined }),
      ...[{ tier: 251 }, { maximum: 249 }, { percentage: 101 }, { percentage: 3.5 }].map(fields =>
        changed({ breakdown: { ...reply.breakdown, volumeDiscount: { ...tier, ...fields } } })),
      ...[{ baseCost: 0.01 }, { baseFormat: 'postcard_5x7' }, { paperUpcharge: -1 }].map(fields =>
        changed({ breakdown: { ...reply.breakdown, printingDetails: { ...details, ...fields } } })),
    ]) assert.equal(checkedEstimate(bad, request), undefined)
  })

  it('requires a saved current design, a single validation and explicit options and never sends contact data', () => {
    const { request } = estimate()
    const mailingOptions = { ...request.mailingOptions, shippingAddress: {
      address_line_1: '100 EXAMPLE WAY', city: 'BOSTON', state: 'MA', zip_code: '02108',
    } }
    const job = { orderId: randomUUID(), deliverableRecords: 250, validationMode: 'skipped_dev',
      totalRecords: 250, undeliverableRecords: 0, validatedAt: new Date() }
    const state = {
      listData: { useMailingData: true, selectedListId: randomUUID(), totalRecords: 250 },
      mailingOptions, accuzipValidation: job, contactCard: { contactCardId: randomUUID(), contactCardData: {
        firstName: 'Test', lastName: 'Sender', address: mailingOptions.shippingAddress,
      } },
      design: { designId: randomUUID(), designJson: { formatId: 'postcard_4x6', orientation: 'landscape',
        pages: { front: [{ id: 'front', type: 'text', content: 'Fictional' }], back: [] } } },
    } as unknown as OrderState
    const normal = estimateInputs(state)
    assert.deepEqual(normal.input, { mailingOptions: request.mailingOptions, recordCount: 250, orientation: 'landscape' })
    assert.equal(normal.addressReady, true)
    assert.equal(estimateInputs({ ...state, mailingOptions: { ...mailingOptions,
      shippingAddress: { ...mailingOptions.shippingAddress, city: '   ' } } }).addressReady, false)
    for (const edit of [
      { addressValidation: { ...job, orderId: 'other' } }, { addressValidation: { ...job, deliverableRecords: 251 } },
      { addressValidation: { ...job, validationMode: 'live' } }, { accuzipValidation: { ...job, deliverableRecords: 249 } },
      { contactCard: undefined }, { design: { ...state.design, designId: 'local-design-draft' } },
      { design: { ...state.design, designJson: { formatId: 'postcard_4x6' } } },
      { mailingOptions: { ...mailingOptions, mailPieceFormat: 'postcard_6x9' } },
      { mailingOptions: { ...mailingOptions, paperStock: undefined } },
      { mailingOptions: { ...mailingOptions, finish: undefined } },
    ]) assert.ok(estimateInputs({ ...state, ...edit } as OrderState).issue)
    assert.match(estimateInputs({ ...state, mailingOptions: { ...mailingOptions, finish: undefined } }).issue ?? '', /finish/)
    assert.equal(estimateRequestSchema.safeParse({ ...request, mailingOptions }).success, false)
  })

  it('keeps both campaign tabs and all forward paths tied to a current estimate in the same private session', function () {
    this.timeout(90000)
    const output = execFileSync(process.execPath, ['-r', './tests/setup/register.js', require.resolve('./mailing-estimate.fixture')], {
      timeout: 80000, windowsHide: true, stdio: 'pipe', encoding: 'utf8',
    })
    assert.match(output, /Mailing estimate checks passed/)
  })
})
