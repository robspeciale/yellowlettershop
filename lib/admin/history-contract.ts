import { z } from 'zod'
import { creditResult } from './credit-contract'
export { creditResult } from './credit-contract'
import { mailingSchema } from '@/lib/orders/mailing-options'

export const id = z.string().uuid()
export const when = z.string().datetime({ offset:true }).refine(value => Number.isFinite(Date.parse(value)))
const count = z.number().int().safe().nonnegative()
export const dollars = z.number().finite().refine(value =>
  Number.isSafeInteger(Math.round(value * 100)) && Math.round(value * 100) / 100 === value)
const cost = dollars.refine(value => value >= 0).nullable()
const state = z.enum(['draft','submitted','proof_ready','proof_approved','processing','shipped','completed',
  'cancelled','rejected','review','failed'])
export const recorded = z.enum(['draft','submitted','processing','shipped','completed','failed','cancelled'])
const positive = z.string().regex(/^[1-9]\d{0,6}$/).transform(Number)
export const filtersSchema = z.object({
  status: recorded.optional(), userId:id.optional(),
  dateFrom:when.optional(), dateTo:when.optional(),
  sortBy:z.enum(['created_at','submitted_at','status']).optional(), sortOrder:z.enum(['asc','desc']).optional(),
  page:positive.optional(), limit:positive.pipe(z.number().max(100)).optional(),
}).strict().refine(({dateFrom,dateTo})=>!dateFrom || !dateTo || Date.parse(dateFrom) <= Date.parse(dateTo))

const person = z.object({ user_id:id,full_name:z.string().nullable() }).strict()
export const staffOrder = z.object({
  id, created_by:id.nullable(), created_at:when.nullable(), submitted_at:when.nullable(),
  displayStatus:state, record_count:count.nullable(), total_cost:cost,
  serviceLevel:mailingSchema.shape.serviceLevel.nullable(), format:mailingSchema.shape.mailPieceFormat.nullable(),
}).strict()
const listed = staffOrder.extend({ user_profiles:person.nullable() }).strict()
  .refine(o=>!o.user_profiles || o.user_profiles.user_id === o.created_by)
export type ListedOrder = z.infer<typeof listed>
export const listing = z.object({
  orders:z.array(listed).max(100), total:count, page:count.min(1), limit:count.min(1).max(100),
}).strict().refine(r=>new Set(r.orders.map(o=>o.id)).size===r.orders.length &&
  r.orders.length===Math.max(0,Math.min(r.limit,r.total-(r.page-1)*r.limit)))

export const paymentState = z.enum(['pending','authorized','captured','refunded','partially_refunded',
  'failed','canceled','cancelled','disputed','processing','requires_capture','review'])
const amounts = z.object({
  status:paymentState.nullable(), amount:cost, amount_captured:cost, amount_refunded:cost,
  captured_at:when.nullable(), refunded_at:when.nullable(),
}).strict()
export const intent = z.string().regex(/^pi_[A-Za-z0-9]+$/)
export const payment = amounts.extend({stripe_payment_intent_id:intent.nullable()}).strict()
export type StaffPayment = z.infer<typeof payment>
const accountPayment = amounts.extend({orderId:id,linked:z.boolean()}).strict()
export const auditAction = z.enum(['order_status_changed','order_payment_captured','order_refunded',
  'order_vendor_assigned','order_dispatched','order_dispatch_status_changed','other'])
const audit = z.object({ id, action:auditAction, created_at:when.nullable() }).strict()
export type StaffEvent = z.infer<typeof audit>
export const detailResult = z.object({
  data:z.object({
    order:staffOrder, user:person.nullable(), payments:z.array(payment).max(1),
    timeline:z.array(audit).max(20).nullable(),refundReview:z.boolean(),
  }).strict(),
}).strict().refine(({data})=>!data.user || data.user.user_id === data.order.created_by)

const note = z.object({id, content:z.string().refine(value=>!!value.trim()), created_at:when}).strict()
export const staffNotes = z.array(note).max(50).refine(rows=>new Set(rows.map(row=>row.id)).size===rows.length)
const profile = person.extend({ created_at:when.nullable(),role:z.string(),account_status:z.string().nullable() })
export const accountResult = z.object({
  data:z.object({
    profile, email:z.string().nullable(), lastSignIn:when.nullable(), accountVerified:z.boolean(),
    orders:z.array(staffOrder).max(20), orderCount:count, payments:z.array(accountPayment).max(20),
    notes:staffNotes.nullable(), credits:creditResult.nullable(),
  }).strict(),
}).strict().refine(({data})=>{
  const ids = new Set(data.orders.map(o=>o.id))
  return (!data.credits || data.credits.userId===data.profile.user_id) &&
    data.orders.every(o=>o.created_by === data.profile.user_id) &&
    data.orders.length===Math.min(data.orderCount,20) && ids.size===data.orders.length &&
    new Set(data.payments.map(p=>p.orderId)).size===data.payments.length &&
    data.payments.every(p=>ids.has(p.orderId))
})

export const accessHeader = 'x-yls-access-only'
export const displayCost = (n:number|null) => n==null ? 'Unavailable' : '$'+n.toFixed(2)
export const displayDate = (s:string|null) => s ? new Date(s).toLocaleDateString() : 'Unavailable'
