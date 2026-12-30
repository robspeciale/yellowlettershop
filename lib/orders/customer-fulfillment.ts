import { z } from 'zod'
import { packageEvidenceFields, paymentEvidenceFields, productionStep } from '@/lib/fulfillment/production-evidence'
import { createClient } from '@/utils/supabase/service'
import { summarizeOrderRow, type MailingReview, type OrderSummary } from './order-summary'
import { customerProof } from './customer-proof'
import { consistentProofDecision } from './proof-review'
import { dispatchReadLimit, consistentAttempts, pendingMailingReview, recordedMailingReview, type MailingEvidence } from './mailing-review'

export const shipmentFields = `id,status,created_by,payment_status,shipped_at,delivered_at,proof_approved_by,proof_approved_at,record_count,${paymentEvidenceFields},vendor_assignments,tracking_numbers,order_dispatches(id,order_id,vendor_id,status,dispatched_at,accepted_at,shipped_at,delivered_at,tracking_number,tracking_carrier,correction:package->trackingCorrection,review_hold:package->>reviewHold,${packageEvidenceFields})` as const

const assignment = z.object({ dispatchId: z.string().uuid(), vendorId: z.string().uuid() })
const dispatch = z.object({
  id: z.string().uuid(), vendor_id: z.string().uuid(), order_id: z.string().uuid(),
  status: z.string(), dispatched_at: z.string().datetime({ offset: true }),
  shipped_at: z.string().datetime({ offset: true }), delivered_at: z.string().datetime({ offset: true }).nullable(),
  correction: z.object({ pending: z.literal(false) }).nullable(),
  tracking_number: z.string().trim().min(1).nullable(), tracking_carrier: z.string().trim().min(1).nullable(),
})

type Evidence = {
  id: string
  status: string
  created_by?: string
  payment_status?: string | null
  total_cost?: number | null
  amount_captured?: number | null
  proof_approved_at?: string | null
  approved_pdf?: unknown
  record_count?: number | null
  shipped_at?: string | null
  delivered_at?: string | null
  vendor_assignments: unknown
  tracking_numbers: unknown
  order_dispatches: unknown[]
}

function held(order: OrderSummary, mailingReview: MailingReview): OrderSummary {
  const status = ['shipped', 'completed'].includes(order.status) ? 'review' : order.status
  return { ...order, status, mailingReview, displayStatus: 'review', trackingNumber: null, trackingCarrier: null }
}

// Keep the original read bound to the proof shown to the owner. Never take
// the file revision from a second query that might describe a different PDF.
export function ownerSummary(owner: string, row: Parameters<typeof summarizeOrderRow>[0] & {
  proof_approved_by?: unknown
}, digest: unknown) {
  const summary = summarizeOrderRow(row)
  const proof = customerProof(owner, row.id, row.proof_urls, digest)
  summary.proofUrl = proof?.url ?? null
  if (proof?.revision) summary.proofRevision = proof.revision
  const advanced = ['processing', 'shipped', 'completed'].includes(row.status)
  if ((advanced || ['draft','submitted'].includes(row.status)) && (
    !consistentProofDecision(owner, row) || (advanced && !row.proof_approved_at) ||
    ((advanced || ['proof_ready','proof_approved'].includes(summary.displayStatus)) && !proof?.revision)
  )) return held(summary, 'production')
  return summary
}

// A paid order can be stopped before the printer receives it. Never turn an
// ambiguous attempt or a recorded exclusion into a normal processing claim.
function processing(order: OrderSummary, evidence?: Evidence): OrderSummary {
  const review = held(order, 'production')
  if (!evidence || evidence.id !== order.id || evidence.status !== order.status ||
      !consistentAttempts(order.id, evidence.order_dispatches)) return review
  if (order.paymentStatus !== 'captured' || evidence.payment_status !== 'captured') return review
  if (evidence.shipped_at != null || evidence.delivered_at != null || evidence.tracking_numbers != null) return review
  if (!evidence.order_dispatches.length) return evidence.vendor_assignments == null ? order : review
  const latest = evidence.order_dispatches[0]
  const reason = recordedMailingReview(latest.review_hold)
  if (reason) return held(order, reason)
  if (latest.purpose === 'proof_preparation' && ['sending', 'sent', 'accepted'].includes(String(latest.status))) {
    return latest.api_test === false && latest.provider === 'redstone' && latest.shipped_at === null &&
      latest.delivered_at === null && latest.tracking_number === null && latest.tracking_carrier === null &&
      latest.notice == null && latest.correction == null ? order : review
  }
  if (!['in_production', 'accepted'].includes(String(latest.status)) ||
      !samePurchase(order, evidence) || productionStep(evidence, latest) !== 'confirmed') return review
  return order
}

// The displayed purchase and the privileged verification query must agree.
function samePurchase(order: OrderSummary, row: Evidence) {
  return order.paymentStatus === 'captured' && order.total === row.total_cost &&
    order.amountCaptured === row.amount_captured && order.recordCount === row.record_count &&
    !!order.proofApprovedAt && !!row.proof_approved_at && Date.parse(order.proofApprovedAt) === Date.parse(row.proof_approved_at) &&
    !!order.proofRevision && order.proofRevision === row.approved_pdf
}

export function confirmCustomerShipment(summary: OrderSummary, evidence?: Evidence): OrderSummary {
  const order: OrderSummary = { ...summary, trackingNumber:null, trackingCarrier:null }
  if (order.status === 'processing') return processing(order, evidence)
  if (order.status !== 'shipped' && order.status !== 'completed') return order
  const review = held(order, 'production')
  if (!evidence || evidence.id !== order.id || evidence.status !== order.status ||
      !consistentAttempts(order.id, evidence.order_dispatches)) return review
  const target = assignment.safeParse(evidence.vendor_assignments)
  const latest = dispatch.safeParse(evidence.order_dispatches?.[0])
  if (!target.success || !latest.success || evidence.order_dispatches[0].review_hold != null) return review
  const row = latest.data
  const recorded = evidence.order_dispatches[0]
  if (!samePurchase(order, evidence) || productionStep(evidence, recorded) !== 'confirmed') return review
  const delivered = order.status === 'completed'
  if (row.order_id !== order.id || row.id !== target.data.dispatchId || row.vendor_id !== target.data.vendorId ||
      row.status !== (delivered ? 'delivered' : 'shipped') || delivered !== !!row.delivered_at ||
      Date.parse(row.shipped_at) < Date.parse(row.dispatched_at) ||
      (row.delivered_at && Date.parse(row.delivered_at) < Date.parse(row.shipped_at))) return review
  const { tracking_number: number, tracking_carrier: carrier } = row
  if ((number && /[/:\\]|^www\./i.test(number)) || (carrier && !number)) return review
  return { ...order, trackingNumber: number, trackingCarrier: carrier }
}

// Dispatch records are service-only. Recheck ownership and the current order in the
// same query as a bounded dispatch history. Never send assignments or packages to clients.
export async function checkCustomerShipments(owner: string, orders: OrderSummary[], detail?: MailingEvidence) {
  const ids = [...new Set(orders.filter(o => ['processing', 'shipped', 'completed'].includes(o.status)).map(o => o.id))]
  if (!ids.length && !detail) return orders
  const db = createClient()
  const matches = new Map<string, Evidence>()
  for (let i = 0; i < ids.length; i += 50) {
    const batch = new Set(ids.slice(i, i + 50))
    try {
      const { data, error } = await db.from('orders')
        .select(shipmentFields)
        .eq('created_by', owner).in('id', [...batch])
        .order('dispatched_at', { ascending: false, referencedTable: 'order_dispatches' })
        .limit(dispatchReadLimit, { referencedTable: 'order_dispatches' })
      if (error) {
        console.error('Unable to verify customer shipment records')
        continue
      }
      const unique = new Map<string, Evidence>()
      for (const row of data ?? []) {
        if (!batch.has(row.id)) continue
        if (row.created_by !== owner || unique.has(row.id)) {
          unique.delete(row.id)
          batch.delete(row.id)
        } else unique.set(row.id, row)
      }
      for (const [id,row] of unique) matches.set(id,row)
    } catch {
      console.error('Unable to verify customer shipment records')
    }
  }
  const results = orders.map(order => confirmCustomerShipment(order, matches.get(order.id)))
  // Recheck the snapshot only on the owner detail page before dispatch. Lists
  // read recorded holds in batches and never load hundreds of mailing lists.
  if (detail && results.length === 1) {
    const order = results[0]
    if (order.id !== detail.id || orders[0].status !== detail.status) return [held(order, 'unverified')]
    if ((!order.mailingReview || order.status === 'submitted') && !matches.get(order.id)?.order_dispatches.length) {
      const reason = await pendingMailingReview(db, owner, detail)
      if (reason) return [held(order, reason)]
    }
  }
  return results
}
