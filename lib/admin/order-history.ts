import { z } from 'zod'
import { confirmCustomerShipment, ownerSummary, shipmentFields } from '@/lib/orders/customer-fulfillment'
import { mailingSchema } from '@/lib/orders/mailing-options'
import { id, intent, payment, paymentState, staffOrder, when } from './history-contract'

// The database read includes private matching evidence. Only the projections
// below may leave the server. Never spread a database row into a response.
export const staffFields = `${shipmentFields},created_at,submitted_at,amount_authorized,stripe_payment_intent_id,refunded_at,service:metadata->order_state->mailingOptions->>serviceLevel,format:metadata->order_state->mailingOptions->>mailPieceFormat` as const

const stamp = when.nullish().transform(s=>s ?? null)
const snapshot = z.object({
  id, created_by:id.nullable(), status:z.string().nullable(), created_at:stamp, submitted_at:stamp,
  proof_approved_at:z.string().nullish(), record_count:z.number().int().nonnegative().safe().nullish(),
  payment_status:z.string().nullish(), amount_authorized:z.number().nullish(),
  total_cost:z.number().nullish(), amount_captured:z.number().nullish(),
  vendor_assignments:z.unknown(), tracking_numbers:z.unknown(), order_dispatches:z.array(z.unknown()),
}).passthrough()

export function staffSummary(raw:unknown) {
  const row = snapshot.parse(raw)
  const record = { ...row, created_by:row.created_by ?? undefined, status:row.status ?? 'review',
    vendor_assignments:row.vendor_assignments,
    tracking_numbers:row.tracking_numbers }
  const displayStatus = row.created_by
    ? confirmCustomerShipment(ownerSummary(row.created_by, record, row.approved_pdf),record).displayStatus
    : 'review'
  return staffOrder.parse({
    id:row.id, created_by:row.created_by, created_at:row.created_at, submitted_at:row.submitted_at,
    displayStatus, total_cost:row.total_cost ?? null, record_count:row.record_count ?? null,
    format:mailingSchema.shape.mailPieceFormat.nullable().catch(null).parse(row.format),
    serviceLevel:mailingSchema.shape.serviceLevel.nullable().catch(null).parse(row.service),
  })
}

export function inlinePayments(order: Record<string,unknown>) {
  if (!order?.stripe_payment_intent_id && !order?.payment_status && !order?.captured_at &&
      !order?.refunded_at && !order?.amount_captured && !order?.amount_refunded) return []
  return [payment.parse({
    stripe_payment_intent_id:intent.nullable().catch(null).parse(order.stripe_payment_intent_id),
    status:paymentState.nullable().catch('review').parse(order.payment_status ?? null),
    amount:order.total_cost ?? null, amount_captured:order.amount_captured ?? null,
    amount_refunded:order.amount_refunded ?? null, captured_at:order.captured_at ?? null,
    refunded_at:order.refunded_at ?? null,
  })]
}

export function accountPayments(row:Record<string,unknown>) {
  return inlinePayments(row).map(({status,amount,amount_captured,amount_refunded,captured_at,refunded_at,stripe_payment_intent_id}) =>
    ({orderId:id.parse(row.id),linked:!!stripe_payment_intent_id,status,amount,amount_captured,amount_refunded,captured_at,refunded_at}))
}

export function checkedPage<T extends { id:string }>(
  result:{data:T[]|null;error:unknown;count:number|null}, limit:number, offset=0,
) {
  const {data,error,count} = result
  if (error || !Array.isArray(data) || count === null || !Number.isSafeInteger(count) || count < 0 ||
      Math.max(0,Math.min(limit,count-offset)) !== data.length ||
      new Set(data.map(r=>id.parse(r.id))).size !== data.length) {
    throw Error('Incomplete history')
  }
  return { rows:data, total:count }
}
