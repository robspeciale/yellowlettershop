// Test-only, read-only exercise for a single homogeneous, full-rate mailing.
// Rebuild from evidence each time. Never increment a ledger or reprice an order.
import { z } from 'zod'
import { customerBatchStatus, planBatches } from '@/lib/orders/batch-planner'
import { quoteBatch } from '@/lib/orders/batch-policy'
import { documents } from '@/lib/reconciliation/postage-contract'
import { reconcilePostage } from '@/lib/reconciliation/postage-match'
import { approvedRun, plannedAt, reviewer } from './combined-invoice.fixture'

const ref=z.string().regex(/^SIM-[A-Z0-9-]{1,48}$/)
const positive=z.number().int().positive().max(1_000_000)
const cents=z.number().int().nonnegative().max(1_000_000_000)
const link={invoiceId:ref,version:positive,job:ref}
const direct=z.object({segment:ref,cents}).strict()
const extra=direct.extend({line:ref})
const portions=z.array(z.object({segment:ref,pieces:positive,revision:positive}).strict()).min(2).max(1000)
const packetSchema=z.object({
  documents,
  breakdown:z.object({
    ...link,revision:positive,totalCents:cents,segments:portions,
    other:direct,excess:extra,credits:z.array(extra.extend({...link,id:ref})).min(1).max(100),
  }).strict(),
}).strict()
type Segment=z.infer<typeof portions>[number]
type Run=ReturnType<typeof approvedRun>
const hold=(reason:string)=>({status:'review' as const,reason})
const sum=(values:number[])=>values.reduce((a,b)=>a+b,0)

// Largest remainders per shared invoice line. Ties use the immutable segment key.
// Limits keep each cents × pieces product at or below 10^15, an exact integer.
export function apportion(amount:number, input:Segment[]) {
  cents.parse(amount)
  const parts=portions.parse(input)
  const count=sum(parts.map(p=>p.pieces))
  if (count>1_000_000 || new Set(parts.map(p=>p.segment)).size!==parts.length) {
    throw Error('Check production segments')
  }
  const shares=parts.map(({segment,pieces})=>{
    const value=amount*pieces
    return {segment,cents:Math.floor(value/count),remainder:value%count}
  })
  const remaining=amount-sum(shares.map(s=>s.cents))
  shares.sort((a,b)=>b.remainder-a.remainder || (a.segment<b.segment?-1:a.segment>b.segment?1:0))
  for (let i=0;i<remaining;i++) shares[i].cents++
  return new Map(shares.map(s=>[s.segment,s.cents]))
}

function verifiedOrders(run:Run,segments:Segment[]) {
  const {bookings,mailing}=run
  if (bookings.length!==segments.length || new Set(segments.map(s=>s.segment)).size!==segments.length ||
      new Set(bookings.map(b=>b.segment)).size!==bookings.length ||
      sum(segments.map(s=>s.pieces))!==mailing.quantity) return false
  const planned=planBatches(bookings.map(b=>b.order),plannedAt)
  const complete=planBatches(bookings.map(b=>b.mailed),mailing.mailDate+'T18:00:00Z')
  if (planned.groups.length!==1 || planned.groups[0].quantity!==mailing.quantity ||
      planned.rows.some(r=>r.status!=='scheduled') || complete.rows.some(r=>r.status!=='mailed')) return false
  return bookings.every(({order,mailed,segment,baseCents,agreedCents})=>{
    const part=segments.find(s=>s.segment===segment)
    const quote=quoteBatch(order.selection)
    const update=complete.rows.find(r=>r.id===order.id)
    return part?.pieces===order.selection.quantity && part.revision===order.revision &&
      order.selection.format==='letter' && order.selection.mailClass===mailing.mailClass &&
      order.mappingVerified && order.product===mailed.product && order.envelope===mailed.envelope &&
      order.printMode===mailed.printMode && mailed.mappingVerified && update &&
      customerBatchStatus(order,{...order,stage:'mailed'},update)?.status==='mailed' &&
      cents.safeParse(baseCents).success && cents.safeParse(agreedCents).success &&
      quote.feeCents!==null && baseCents+quote.feeCents===agreedCents
  })
}

export function reviewCombined(staff:typeof reviewer, input:unknown, run:Run=approvedRun()) {
  if (process.env.NODE_ENV==='production' || staff?.verified!==true ||
      !['admin','super_admin'].includes(staff.role) || staff.workspace!=='SIM-YLS' ||
      run.mailing.tenant!==staff.workspace) return {status:'denied' as const}
  const parsed=packetSchema.safeParse(input)
  if (!parsed.success) return hold('incomplete-or-invalid-packet')
  const {breakdown:detail,documents:received}=parsed.data
  const {mailing,bookings,dispute}=run
  if (!verifiedOrders(run,detail.segments)) return hold('verify-order-mapping-and-approvals')

  const match=reconcilePostage({orders:[mailing],documents:received})
  const {invoice,statement,receipt}=match.rows[0]
  if (match.matched!==1 || match.unassigned.length || !invoice || !statement || !receipt ||
      invoice.id!==run.invoiceId || invoice.version!==run.invoiceVersion ||
      receipt.id!==run.receiptId || statement.id!==run.statementId ||
      detail.invoiceId!==invoice.id || detail.version!==invoice.version ||
      detail.job!==mailing.job || detail.revision!==mailing.revision) return hold('verify-current-documents')

  const {excess,other,credits}=detail
  if (statement.bands.length!==1 || statement.preparation!=='full_rate' ||
      statement.bands[0].unitTenThousandths!==run.postageTenThousandths ||
      invoice.printCents!==Math.floor((mailing.quantity*run.printTenThousandths+50)/100) ||
      invoice.handlingCents!==run.handlingCents || invoice.otherCents!==other.cents ||
      other.segment!==run.direct.segment || other.cents!==run.direct.cents ||
      invoice.postageCents!==match.cents+excess.cents || excess.segment!==dispute.segment ||
      excess.line!==dispute.line || excess.cents!==dispute.cents) return hold('verify-line-amounts-and-owners')

  // Each copy must be the same documented reversal of the original excess.
  // Its amount is already on the invoice. A credit memo never reduces the net again.
  if (credits.some(c=>c.id!==dispute.creditId || c.invoiceId!==invoice.id ||
      c.version!==invoice.version || c.job!==mailing.job || c.segment!==excess.segment ||
      c.line!==excess.line || c.cents!==excess.cents || c.cents!==invoice.postageCreditCents)) {
    return hold('verify-credit')
  }
  const grossCents=invoice.printCents+invoice.postageCents+invoice.handlingCents+invoice.otherCents
  const netCents=grossCents-invoice.postageCreditCents
  if (netCents!==detail.totalCents) return hold('verify-invoice-total')

  const printing=apportion(invoice.printCents,detail.segments)
  const handling=apportion(invoice.handlingCents,detail.segments)
  const postage=apportion(match.cents,detail.segments)
  const rows=bookings.map(({segment,order,agreedCents})=>{
    const printCents=printing.get(segment)!
    const handlingCents=handling.get(segment)!
    const otherCents=segment===other.segment?other.cents:0
    const postageCents=postage.get(segment)!+(segment===excess.segment?excess.cents:0)
    const creditCents=segment===credits[0].segment?credits[0].cents:0
    const costCents=printCents+handlingCents+otherCents+postageCents-creditCents
    return {id:order.id,pieces:order.selection.quantity,printCents,handlingCents,otherCents,
      postageCents,creditCents,costCents,revenueCents:agreedCents,contributionCents:agreedCents-costCents}
  })
  const revenueCents=sum(rows.map(r=>r.revenueCents))
  const contributionCents=revenueCents-netCents
  if (sum(rows.map(r=>r.printCents))!==invoice.printCents ||
      sum(rows.map(r=>r.postageCents))!==invoice.postageCents ||
      sum(rows.map(r=>r.creditCents))!==invoice.postageCreditCents ||
      sum(rows.map(r=>r.handlingCents))!==invoice.handlingCents ||
      sum(rows.map(r=>r.otherCents))!==invoice.otherCents ||
      sum(rows.map(r=>r.costCents))!==netCents ||
      sum(rows.map(r=>r.contributionCents))!==contributionCents) return hold('allocation-does-not-balance')
  return {status:'matched' as const,rows,grossCents,creditCents:invoice.postageCreditCents,
    netCents,revenueCents,contributionCents,losses:rows.filter(r=>r.contributionCents<0).map(r=>r.id),
    repeatedDocuments:match.replays,repeatedCredits:credits.length-1,superseded:match.rows[0].superseded}
}

// Customers see only their independently booked amount and existing private status.
// The customer path never consumes the supplier packet or the staff allocation.
export function customerView(scope:{tenant:string;customer:string;verified:boolean},id:string) {
  if (process.env.NODE_ENV==='production' || scope?.verified!==true) return null
  const {bookings,mailing}=approvedRun()
  const own=bookings.find(b=>b.order.id===id && b.order.tenant===scope.tenant && b.order.customer===scope.customer)
  if (!own) return null
  const row=planBatches([own.mailed],mailing.mailDate+'T18:00:00Z').rows[0]
  const status=customerBatchStatus(scope,own.mailed,row)
  return status && {...status,agreedCents:own.agreedCents}
}
