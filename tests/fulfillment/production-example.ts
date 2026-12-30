import { randomUUID } from 'node:crypto'
import { projectedPackage } from '@/lib/fulfillment/production-evidence'

// Independent fictional facts. Never infer a receipt from the row under test.
export function productionExample(orderId: string = randomUUID(), ownerId: string = randomUUID(),
  vendorId: string = randomUUID(), dispatchId: string = randomUUID()) {
  const identity = {
    orderId, ownerId, vendorId, dispatchId, jobId: 'fictional-job-18', revision: 3,
    approvedPdf: 'a'.repeat(64), supplierPdf: 'e'.repeat(64), packageDigest: 'b'.repeat(64),
    pieces: 2, chargeId: 'ch_FictionalRecord', amountCents: 250,
  }
  const receipt = (id: string, at: string) => ({ id, at, revision: 3 })
  const record = {
    identity, environment: 'production', current: true, currency: 'usd', held: false, reviewer: randomUUID(),
    written: receipt('written', '2026-12-10T12:30:00Z'),
    portal: receipt('portal', '2026-12-10T12:40:00Z'),
    release: receipt('manual', '2026-12-10T12:45:00Z'),
    production: receipt('printed', '2026-12-10T13:00:00Z'),
    shipment: { ...receipt('mailed', '2026-12-11T13:10:00Z'), number: null as string | null,
      carrier: null as string | null,
      correction: null as null | { supplierReference: string; previousNumber: string | null; previousCarrier: string | null } },
    delivery: receipt('arrived', '2026-12-14T15:20:00Z'),
  }
  const order = {
    id: orderId, shipped_at: null, delivered_at: null, created_by: ownerId, payment_status: 'captured', paid_live: true,
    total_cost: 2.5, amount_captured: 2.5, amount_refunded: 0, record_count: 2,
    captured_at: '2026-12-10T11:45:00Z', hold_end: '2026-12-10T20:00:00Z',
    proof_urls: [ownerId + '/proofs/order-' + orderId + '-' + identity.approvedPdf + '.pdf'],
    revision: identity.approvedPdf, metadata: { proof_sha256:identity.approvedPdf },
    approved_pdf: identity.approvedPdf, charge_ref: identity.chargeId,
    proof_approved_at: '2026-12-10T11:35:00Z', proof_approved_by: ownerId,
    vendor_assignments: { dispatchId, vendorId }, tracking_numbers: null,
  }
  const details = {
    purpose: 'production', provider: 'redstone', apiTest: false, vendorId, recordCount: 2,
    proofSha256: identity.approvedPdf, packageSha256: identity.packageDigest, supplierJobId: identity.jobId,
    supplierProofSha256: identity.supplierPdf, proofRevision: 3, safeToRetry: false,
  }
  const dispatch = {
    id: dispatchId, order_id: orderId, vendor_id: vendorId, status: 'in_production',
    dispatched_at: '2026-12-10T12:00:00Z', accepted_at: '2026-12-10T12:15:00Z',
    shipped_at: null, delivered_at: null, tracking_number: null, tracking_carrier: null,
  }
  return { order, details, dispatch, projected: { ...dispatch, ...projectedPackage(details) }, record }
}
