import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { mock } from 'node:test'
import { describe, it } from 'mocha'
import { productionEvidence, matchesShipment } from '@/lib/fulfillment/production-evidence'
import * as source from '@/lib/fulfillment/production-record'
import { productionExample } from './production-example'

describe('Independent release and shipment evidence', () => {
  it('has no active release source and ignores flags on a stored package', () => {
    const { order, projected, record } = productionExample()
    assert.equal(source.readProductionRecord(record.identity), null)
    assert.equal(productionEvidence(order, { ...projected, productionVerified: true, record }), null)
  })

  it('matches an exact current manual release, never a receipt about another job, proof or customer', () => {
    const { order, projected, record } = productionExample()
    let reply: unknown = record
    const reader = mock.method(source, 'readProductionRecord', () => reply)
    try {
      assert.ok(productionEvidence(order, projected))
      const wrongId = randomUUID()
      for (const field of Object.keys(record.identity)) {
        reply = { ...record, identity: { ...record.identity, [field]: wrongId } }
        assert.equal(productionEvidence(order, projected), null, field)
      }
      for (const name of ['written', 'portal', 'release', 'production', 'shipment', 'delivery'] as const) {
        for (const alteration of [null, { ...record[name], revision: 2 }, { ...record[name], at: '2026-12-01T00:00:00Z' }]) {
          if (!alteration && name === 'delivery') continue
          reply = { ...record, [name]: alteration }
          assert.equal(productionEvidence(order, projected), null, name)
        }
      }
      for (const change of [{ held: true }, { reviewer: '' }, { current: false }, { environment: 'test' },
        { currency: 'eur' }, { portal: record.written }, { delivery: { ...record.delivery, at: '2999-01-01T00:00:00Z' } }]) {
        reply = { ...record, ...change }
        assert.equal(productionEvidence(order, projected), null)
      }
      reply = { ...record, shipment: null, delivery: null }
      const printing = productionEvidence(order, projected)
      assert.ok(printing)
      assert.equal(matchesShipment(printing, null, null, null), false)
      assert.equal(productionEvidence(order, { ...projected, status: 'shipped', shipped_at: record.shipment.at }), null)
      reply = undefined
      assert.equal(productionEvidence(order, projected), null)
      reader.mock.mockImplementation(() => { throw Error('Fictional outage') })
      assert.equal(productionEvidence(order, projected), null)
    } finally { reader.mock.restore() }
  })

  it('rejects wrong scope, late approval, unconfirmed payment, stale or held dispatch data', () => {
    const { order, projected, record } = productionExample()
    const reader = mock.method(source, 'readProductionRecord', () => record)
    try {
      for (const change of [{ created_by: randomUUID() }, { proof_approved_by: randomUUID() },
        { proof_approved_at: '2026-12-10T11:50:00Z' }, { paid_live: false }, { paid_live: 'true' }, { paid_live: undefined }, { payment_status: 'authorized' },
        { hold_end: '2026-12-10T15:35:00Z' }, { hold_end: null }, { captured_at: order.hold_end }, { captured_at: '2026-12-10T20:01:00Z' }, { captured_at: '2026-12-10T12:20:00Z' },
        { total_cost: 3 }, { amount_captured: 2.4999 }, { amount_refunded: 1 }, { charge_ref: 'ch_Mismatch' },
        { proof_urls:null }, { proof_urls:['wrong-file.pdf'] }, { vendor_assignments: null }, { record_count: 3 }, { approved_pdf: 'f'.repeat(64) }]) {
        assert.equal(productionEvidence({ ...order, ...change }, projected), null, Object.keys(change).join(','))
      }
      for (const change of [{ vendor_id: randomUUID() }, { id: randomUUID() }, { status: 'sent' },
        { provider:undefined }, { provider:'email' }, { api_test:'false' },
        { purpose: undefined }, { purpose: 'proof_preparation' }, { api_test: true }, { api_test: undefined },
        { review_hold: 'production' }, { can_retry: true }, { retry_stage: 'file_staging' },
        { proof_revision: 4 }, { supplier_pdf: 'f'.repeat(64) }, { job_id: 'other' }, { pieces: 1 },
        { accepted_at: null }, { accepted_at: '2026-12-10T11:59:00Z' }, { delivered_at: record.delivery.at },
        { status: 'shipped', shipped_at: record.delivery.at }]) {
        assert.equal(productionEvidence(order, { ...projected, ...change }), null, Object.keys(change).join(','))
      }
      const original = productionEvidence(order, projected)
      assert.ok(matchesShipment(original, null, null, null))
      record.shipment.number = '00002'
      record.shipment.carrier = 'USPS'
      record.shipment.correction = { previousNumber: '00001', previousCarrier: 'USPS', supplierReference: 'B' }
      const current = productionEvidence(order, projected)
      assert.ok(matchesShipment(current, '00002', 'USPS', record.shipment.correction))
      assert.equal(matchesShipment(current, '00001', 'USPS', null), false)
      assert.equal(matchesShipment(current, '00002', 'USPS', { ...record.shipment.correction, supplierReference: 'A' }), false)
    } finally { reader.mock.restore() }
  })
})
