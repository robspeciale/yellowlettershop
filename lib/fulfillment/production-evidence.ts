import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { customerProof } from '@/lib/orders/customer-proof'
import { beforeProofDeadline } from '@/lib/payments/proof-deadline'
import { readProductionRecord, type ProductionIdentity } from './production-record'

// Order and package projections for read-only checks. Private identifiers and
// the supplied evidence stay on the server, outside customer and staff output.
export const paymentEvidenceFields = 'proof_urls,total_cost,amount_captured,amount_refunded,captured_at,approved_pdf:metadata->>proof_sha256,paid_live:metadata->order_state->payment->livemode,charge_ref:metadata->>charge_id,hold_end:metadata->>capture_before'
export const receiptFields = 'api_test:package->apiTest,outcome:package->>outcome,due_date:package->>dueDate,job_type:package->>jobType,job_id:package->>supplierJobId,supplier_pdf:package->>supplierProofSha256,proof_revision:package->proofRevision,retry_stage:package->>retryStage,can_retry:package->safeToRetry,notice:package->>shipmentNotice'
export const packageEvidenceFields = `purpose:package->>purpose,provider:package->>provider,printer:package->>vendorId,package_digest:package->>packageSha256,customer_pdf:package->>proofSha256,pieces:package->recordCount,${receiptFields}` as const

const id = z.string().uuid()
const digest = z.string().regex(/^[0-9a-f]{64}$/)
const token = z.string().min(1).max(160).regex(/^[A-Za-z0-9._-]+$/)
const time = z.string().datetime({ offset: true }).transform(value => Date.parse(value)).pipe(z.number().finite())
const count = z.number().int().positive().safe()
const dollars = z.number().finite().positive().refine(value =>
  Number.isSafeInteger(Math.round(value * 100)) && Math.round(value * 100) / 100 === value)
const orderFacts = z.object({
  id, created_by: id, payment_status: z.literal('captured'), paid_live: z.literal(true),
  total_cost: dollars, amount_captured: dollars, amount_refunded: z.literal(0).nullable(),
  captured_at: time, hold_end: z.string(), charge_ref: z.string().regex(/^ch_[a-zA-Z0-9]+$/),
  record_count: count, proof_urls: z.unknown(), approved_pdf: digest, proof_approved_at: time, proof_approved_by: id,
  vendor_assignments: z.object({ dispatchId: id, vendorId: id }),
})
const dispatchFacts = z.object({
  id, order_id: id, vendor_id: id, dispatched_at: time, accepted_at: time,
  status: z.enum(['accepted','in_production','shipped','delivered']),
  shipped_at: time.nullable(), delivered_at: time.nullable(),
  purpose: z.literal('production'), provider: z.literal('redstone'), api_test: z.literal(false), printer: id,
  customer_pdf: digest, package_digest: digest, job_id: token, supplier_pdf: digest,
  proof_revision: count, pieces: count, review_hold: z.never().nullish(),
  retry_stage: z.never().nullish(), can_retry: z.literal(false).nullish(),
})

// These are internal requirements for the simulation, not a supplier payload.
const receipt = z.object({ id: token, revision: count, at: time })
const tracking = z.string().min(1).max(100).regex(/^[^/:\\\p{Cc}]+$/u)
  .refine(value => value === value.trim() && !/^www\./i.test(value))
const shipment = receipt.extend({
  number: tracking.nullable(), carrier: tracking.nullable(),
  correction: z.object({ supplierReference: token, previousNumber: tracking.nullable(),
    previousCarrier: tracking.nullable() }).strict().nullable(),
}).refine(value => !!value.number || (!value.carrier && !value.correction))
const record = z.object({
  identity: z.record(z.unknown()), environment: z.literal('production'), current: z.literal(true),
  currency: z.literal('usd'), held: z.literal(false), reviewer: id,
  written: receipt, portal: receipt, release: receipt, production: receipt,
  shipment: shipment.nullable(), delivery: receipt.nullable(),
})

export function projectedPackage(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const p = value as Record<string, unknown>
  return {
    purpose: p.purpose, provider: p.provider, api_test: p.apiTest, printer: p.vendorId, package_digest: p.packageSha256,
    outcome: p.outcome, due_date: p.dueDate, job_type: p.jobType,
    customer_pdf: p.proofSha256, job_id: p.supplierJobId, supplier_pdf: p.supplierProofSha256,
    proof_revision: p.proofRevision, pieces: p.recordCount, review_hold: p.reviewHold,
    retry_stage: p.retryStage, can_retry: p.safeToRetry, notice: p.shipmentNotice, correction: p.trackingCorrection,
  }
}

// Binding the current order to the exact dispatch is necessary even for
// repairs. A lost acknowledgement cannot turn a proof job into a print job.
export function productionEvidence(order: unknown, dispatch: unknown) {
  const checked = orderFacts.safeParse(order)
  const attempt = dispatchFacts.safeParse(dispatch)
  if (!checked.success || !attempt.success) return null
  const o = checked.data, d = attempt.data
  if (customerProof(o.created_by, o.id, o.proof_urls, o.approved_pdf)?.revision !== o.approved_pdf ||
      o.created_by !== o.proof_approved_by || o.amount_captured !== o.total_cost ||
      !beforeProofDeadline(o.hold_end, o.proof_approved_at) || o.captured_at >= Date.parse(o.hold_end) ||
      o.id !== d.order_id || o.vendor_assignments.dispatchId !== d.id ||
      d.vendor_id !== o.vendor_assignments.vendorId || d.printer !== d.vendor_id ||
      o.approved_pdf !== d.customer_pdf || o.record_count !== d.pieces) return null
  const identity: ProductionIdentity = {
    orderId: o.id, ownerId: o.created_by, vendorId: d.vendor_id, dispatchId: d.id,
    jobId: d.job_id, revision: d.proof_revision, approvedPdf: o.approved_pdf,
    supplierPdf: d.supplier_pdf, packageDigest: d.package_digest, pieces: d.pieces,
    chargeId: o.charge_ref, amountCents: Math.round(o.total_cost * 100),
  }

  let raw: unknown
  try {
    raw = readProductionRecord({ ...identity })
  } catch {
    // A failed lookup is a hold, including on a notice retry.
    return null
  }
  const result = record.safeParse(raw)
  if (!result.success || !isDeepStrictEqual(result.data.identity, identity)) return null
  const evidence = result.data
  const { written, portal, release, production, shipment, delivery } = evidence
  const events = [written, portal, release, production, ...(shipment ? [shipment] : []), ...(delivery ? [delivery] : [])]
  if (events.some(r => r.revision !== identity.revision) ||
      new Set(events.map(r => r.id)).size !== events.length || (delivery && !shipment)) return null
  const times = [o.proof_approved_at, o.captured_at, d.dispatched_at, d.accepted_at,
    ...events.map(r => r.at), Date.now()]
  if (times.some((value, i) => i > 0 && value < times[i - 1])) return null
  const mailed = d.status === 'shipped' || d.status === 'delivered'
  if (mailed !== (d.shipped_at !== null) || (d.status === 'delivered') !== (d.delivered_at !== null) ||
      (mailed && d.shipped_at !== shipment?.at) ||
      (d.delivered_at !== null && d.delivered_at !== delivery?.at)) return null
  return { shipment, delivery }
}

export function matchesShipment(
  evidence: ReturnType<typeof productionEvidence>, number: unknown, carrier: unknown, correction: unknown,
) {
  const shipment = evidence?.shipment
  if (!shipment || shipment.number !== number || shipment.carrier !== carrier) return false
  if (correction == null) return shipment.correction === null
  if (typeof correction !== 'object' || Array.isArray(correction)) return false
  const { previousNumber, previousCarrier, supplierReference } = correction as Record<string, unknown>
  return isDeepStrictEqual(shipment.correction, { previousNumber, previousCarrier, supplierReference })
}

const orderStep = z.object({
  status: z.enum(['processing','shipped','completed']),
  shipped_at: time.nullable(), delivered_at: time.nullable(),
})
const dispatchStep = z.object({
  status: z.enum(['accepted','in_production','shipped','delivered']),
  tracking_number: tracking.nullable(), tracking_carrier: tracking.nullable(),
  correction: z.object({ pending:z.literal(false) }).nullish(), notice: z.string().nullish(),
})

// The order can trail an interrupted dispatch by one write. Dates on the
// order must still match the last completed step. Never clear an older date.
export function orderDatesAgree(order: unknown, evidence: ReturnType<typeof productionEvidence>) {
  const step = orderStep.safeParse(order)
  if (!step.success || !evidence) return false
  const { status, shipped_at, delivered_at } = step.data
  if (status === 'processing') return shipped_at === null && delivered_at === null
  return shipped_at === evidence.shipment?.at &&
    (status === 'completed' ? delivered_at === evidence.delivery?.at : delivered_at === null)
}

// A recoverable partial write allows one staff repair, but never authorizes
// publishing tracking or making a mailing claim to the customer.
export function productionStep(order: unknown, dispatch: unknown): 'confirmed' | 'repair' | null {
  const evidence = productionEvidence(order, dispatch)
  const attempt = dispatchStep.safeParse(dispatch)
  if (!attempt.success || !orderDatesAgree(order, evidence)) return null
  const o = order as { status: string; tracking_numbers: unknown }
  const { status, tracking_number: number, tracking_carrier: carrier, notice } = attempt.data
  const correction = (dispatch as Record<string, unknown>).correction
  if (status === 'accepted' || status === 'in_production') {
    return o.status === 'processing' && o.tracking_numbers === null && number === null && carrier === null &&
      correction == null && notice == null ? 'confirmed' : null
  }
  if (!matchesShipment(evidence, number, carrier, correction)) return null
  const expected = number ? [carrier ? { number, carrier } : { number }] : null
  if (o.status === 'processing') {
    return status === 'shipped' && notice === 'pending' && o.tracking_numbers === null ? 'repair' : null
  }
  if (!isDeepStrictEqual(o.tracking_numbers, expected)) return null
  if (status === 'shipped') {
    if (o.status !== 'shipped') return null
    return notice === 'sent' ? 'confirmed' : notice === 'pending' ? 'repair' : null
  }
  if (notice !== 'sent') return null
  return o.status === 'completed' ? 'confirmed' : 'repair'
}
