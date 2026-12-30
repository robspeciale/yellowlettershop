import { z } from 'zod'
import { dollars, id, when } from './history-contract'

export const serviceResult = z.object({
  data:z.object({
    checkedAt:when,
    services:z.tuple([
      z.object({name:z.literal('Supabase'),status:z.literal('checked')}).strict(),
      z.object({name:z.literal('Stripe'),status:z.literal('unchecked')}).strict(),
      z.object({name:z.literal('AccuZIP'),status:z.literal('unchecked')}).strict(),
    ]),
  }).strict(),
}).strict()

const days = z.string().regex(/^[1-9]\d{0,2}$/).transform(Number).pipe(z.number().max(365))
export const period = z.object({days:days.default('30')}).strict()
export const dashboardQuery = z.union([z.object({view:z.literal('counts')}).strict(),period])

const count = z.number().int().safe().nonnegative()
const amounts = dollars.refine(value=>value>=0)
const counts = z.object({
  total:count.nullable(),thisMonth:count.nullable(),lastMonth:count.nullable(),
}).strict().refine(r=>r.total===null || (r.lastMonth??0)+(r.thisMonth??0)<=r.total)
const overview = z.object({orders:counts,users:counts}).strict()
export const countResult = z.object({
  data:z.object({metrics:overview, checkedAt:when}).strict(),
}).strict()

const customer = z.object({
  userId:id, fullName:z.string().trim().min(1).nullable(),orderCount:count.min(1),totalSpent:amounts,
}).strict()
const day = z.object({date:z.string().date(),revenue:amounts,orders:count}).strict()
const complete = z.object({
  state:z.literal('recorded'),
  revenue:z.object({total:amounts,thisMonth:amounts,lastMonth:amounts}).strict(),
  averageOrderValue:amounts.nullable(),
  capturedOrders:count,
  topCustomers:z.array(customer).max(10),
  timeline:z.array(day).min(1).max(365),
}).strict()
const review = z.object({state:z.literal('review')}).strict()
export const analyticsResult = z.object({
  data:z.object({
    checkedAt:when,metrics:overview,
    payments:z.discriminatedUnion('state',[complete,review]),
  }).strict(),
}).strict().refine(({data:{checkedAt,metrics,payments:p}})=>{
  if (p.state==='review') return true
  const last = Date.parse(checkedAt)
  const total=Math.round(p.revenue.total*100)
  const n=p.capturedOrders
  if ((metrics.orders.total!==null && n>metrics.orders.total) ||
      Math.round(p.revenue.thisMonth*100)+Math.round(p.revenue.lastMonth*100)>total ||
      p.averageOrderValue!==(n ? Math.round(total/n)/100 : null)) return false
  let captures=0,cents=0
  for (const [i,row] of p.timeline.entries()) {
    const date=new Date(last-(p.timeline.length-1-i)*86400000).toISOString().slice(0,10)
    if (row.date!==date || (!row.orders && row.revenue!==0)) return false
    captures+=row.orders
    cents+=Math.round(row.revenue*100)
  }
  const ranked=p.topCustomers
  const shown=ranked.reduce((sum,r)=>sum+r.orderCount,0)
  const amounts=ranked.reduce((sum,r)=>sum+Math.round(r.totalSpent*100),0)
  return captures<=n && cents<=total && (captures!==n || cents===total) &&
    new Set(ranked.map(r=>r.userId)).size===ranked.length && shown<=n && amounts<=total &&
    (shown!==n || amounts===total) && (ranked.length===10 || shown===n)
})
export type ActivityCounts = z.infer<typeof overview>
export type RecordedPayments = z.infer<typeof complete>
