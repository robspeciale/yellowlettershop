import { z } from 'zod'
import { beforeProofDeadline } from '@/lib/payments/proof-deadline'
import { fictionalBatchCalendar, projectBatchDeadline } from './batch-deadline'
import { batchOrderSchema, planBatches, type BatchOrder } from './batch-planner'
import { quoteBatch } from './batch-policy'

const instant = z.string().datetime().max(24).refine(value => {
  const at = Date.parse(value)
  return Number.isFinite(at) && new Date(at).toISOString().slice(0,19) === value.slice(0,19)
})
const pieces = z.number().int().min(0).max(1_000_000)
const cents = z.number().int().min(0).max(1_000_000_000)
const entry = z.object({
  order:batchOrderSchema, queuedAt:instant, cancelled:z.boolean(), reserved:z.boolean(),
  submitted:pieces.positive(), validated:pieces.nullable(), final:pieces.nullable(),
  validatedAt:instant.nullable(), validationRevision:z.number().int().positive().safe(),
  evidenceFor:z.string(), proofApprovedAt:instant.nullable(),
  payment:z.enum(['unpaid','authorized','captured','uncertain']),
  holdExpiresAt:instant.nullable(), captureStartedAt:instant.nullable(), captureConfirmedAt:instant.nullable(),
  receipt:z.string().regex(/^SIM-[A-Z0-9-]{1,80}$/).nullable(), capturedCents:cents.nullable(),
  revenueCents:cents, validationCents:cents.nullable(), processingCents:cents.nullable(), otherCents:cents.nullable(),
}).strict()

export type SmartOrder = z.infer<typeof entry>
type Issue = {id:string; reason:string}
type Queue = {
  ready:SmartOrder[]
  forecast:(Issue & {min:number; max:number})[]
  held:Issue[]
  excluded:string[]
  alerts:string[]
}

// A change detector for the local evidence, never proof of access or supplier approval.
function evidenceKey(order:BatchOrder) {
  return JSON.stringify([order.tenant,order.customer,order.id,order.revision,order.quoteSignature,
    order.product,order.envelope,order.printMode])
}

// Fictional orders use the queue time for approval followed by immediate capture.
// No real Stripe records, mailing lists or checkout prices enter this simulation.
export function smartOrder(input:BatchOrder, queuedAt:string):SmartOrder {
  const order = batchOrderSchema.parse(input)
  const quote = quoteBatch(order.selection)
  const quantity = order.selection.quantity
  const revenueCents = quantity*125 + (quote.feeCents ?? 0)
  const proofApprovedAt = order.proofApproved ? queuedAt : null
  const captureConfirmedAt = order.captureConfirmed ? queuedAt : null
  const holdExpiresAt = new Date(Date.parse(instant.parse(queuedAt)) + 7*86_400_000).toISOString()
  if (captureConfirmedAt && proofApprovedAt && (quote.service==='guaranteed' || quote.service==='economy')) {
    const dates = projectBatchDeadline({
      service:quote.service, calendar:fictionalBatchCalendar, now:queuedAt,
      proofApprovedAt,captureConfirmedAt,holdExpiresAt,
    })
    if (quote.service==='guaranteed') order.latestReleaseAt ??= dates.latestReleaseAt
    else {
      order.economyReviewAt ??= dates.reviewAt
      order.economyDecisionAt ??= dates.decisionAt
    }
  }
  return {
    order,queuedAt,submitted:quantity,validated:quantity,final:quantity,
    validatedAt:queuedAt,validationRevision:order.revision,
    evidenceFor:evidenceKey(order),proofApprovedAt,captureStartedAt:captureConfirmedAt,captureConfirmedAt,holdExpiresAt,
    payment:order.captureConfirmed ? 'captured' : 'unpaid',
    receipt:order.captureConfirmed ? 'SIM-STRIPE-'+order.id : null,
    capturedCents:order.captureConfirmed ? revenueCents : null,
    cancelled:false,reserved:false,revenueCents,validationCents:300,processingCents:200,otherCents:0,
  }
}

function checkEvidence(item:SmartOrder, at:number) {
  const {order,submitted,validated,final,payment,proofApprovedAt,captureStartedAt,captureConfirmedAt,holdExpiresAt}=item
  const quote=quoteBatch(order.selection)
  if (order.selection.format!=='4x6' || order.product!=='SIM-POSTCARD') return 'Review unsupported production format.'
  if (Date.parse(item.queuedAt)>at) return 'Verify the future queue timestamp.'
  if (order.latestReleaseAt && (Date.parse(order.latestReleaseAt)<at ||
      (order.earliestReleaseAt && Date.parse(order.earliestReleaseAt)>Date.parse(order.latestReleaseAt)))) {
    return 'Release window missed or impossible. Escalate immediately to Rob.'
  }
  if (order.writtenApproved || order.portalApproved) return 'Reconcile existing supplier approvals before regrouping.'
  if (quote.blockedReason) return quote.blockedReason
  if (quote.feeCents===null || order.quoteSignature!==quote.signature || item.revenueCents<quote.feeCents) {
    return 'Verify the current quote, service and fee.'
  }
  if (order.approvedRevision!==order.revision || item.evidenceFor!==evidenceKey(order)) {
    return 'Verify stale order, approval or validation evidence.'
  }
  if (validated===0 || final===0 || (validated!==null && validated>submitted) ||
      (final!==null && (validated===null || final>validated || final!==order.selection.quantity))) {
    return 'Reconcile submitted, validated and final counts against the approved quantity.'
  }
  if (!order.mappingVerified) return 'Verify artwork and list mapping.'
  if (payment==='uncertain') return 'Reconcile uncertain Stripe payment.'
  const captured=payment==='captured'
  if (order.proofApproved!==!!proofApprovedAt || (proofApprovedAt && Date.parse(proofApprovedAt)>at)) {
    return 'Verify the proof approval record.'
  }
  if (order.captureConfirmed!==captured || captured!==!!captureStartedAt || captured!==!!captureConfirmedAt ||
      captured!==!!item.receipt || captured!==(item.capturedCents!==null)) {
    return 'Reconcile conflicting payment records.'
  }
  if (payment==='authorized' && !beforeProofDeadline(holdExpiresAt,at)) {
    return 'Reconcile the expired or closing authorization before any capture.'
  }
  if (captured) {
    if (!proofApprovedAt || !captureStartedAt || !captureConfirmedAt || !holdExpiresAt ||
        Date.parse(captureStartedAt)<Date.parse(proofApprovedAt) ||
        !beforeProofDeadline(holdExpiresAt,Date.parse(captureStartedAt)) ||
        Date.parse(captureConfirmedAt)<Date.parse(captureStartedAt) || Date.parse(captureConfirmedAt)>at ||
        Date.parse(captureConfirmedAt)>=Date.parse(holdExpiresAt)) {
      return 'Verify approval before capture and the four-hour payment cutoff.'
    }
    if (item.capturedCents!==item.revenueCents || item.capturedCents<=0) return 'Reconcile the captured amount.'
  }
  // Match validation-statement.timely at the earliest possible mailing. This browser
  // simulation cannot import its Node dependencies. Recheck at actual mailing time.
  if (validated!==null && (item.validationRevision!==order.revision || !item.validatedAt ||
      Date.parse(item.validatedAt)>at || Date.parse(item.validatedAt)<=at-86_400_000)) {
    return 'Refresh stale or missing validation evidence for the current mailing revision.'
  }
  return null
}

function forecast(item:SmartOrder, reason:string) {
  const verified=item.final ?? item.validated
  return {
    id:item.order.id,reason,
    min:verified ?? Math.floor(item.submitted*85/100),
    max:verified ?? Math.floor(item.submitted*95/100),
  }
}

export function prepareQueue(input:SmartOrder[], now:string):Queue {
  const result:Queue={ready:[],forecast:[],held:[],excluded:[],alerts:[]}
  if (process.env.NODE_ENV==='production') return {...result,alerts:['Local simulation only.']}
  const at=Date.parse(instant.parse(now))
  const unique=new Map<string,SmartOrder>()
  const issues=new Map<string,string>()
  const receipts=new Map<string,string>()
  const repeatedReceipts=new Set<string>()
  const malformed=new Set<string>()
  const candidates:SmartOrder[]=[]
  const alerts=new Set<string>()
  for (const raw of input) {
    // Ignore foreign scopes before comparing references or returning any details.
    if (raw?.order?.tenant!=='SIM-YLS') continue
    const id=raw.order.id
    if (!batchOrderSchema.shape.id.safeParse(id).success) {
      alerts.add('Check an invalid fictional order reference.')
      continue
    }
    const parsed=entry.safeParse(raw)
    if (!parsed.success) {
      malformed.add(id)
      continue
    }
    const item=parsed.data
    const previous=unique.get(id)
    if (previous && JSON.stringify(previous)!==JSON.stringify(item)) {
      issues.set(id,'Reconcile conflicting versions of the same order.')
    }
    if (item.receipt) {
      const owner=receipts.get(item.receipt)
      if (owner && owner!==id) {
        for (const ref of [owner,id]) repeatedReceipts.add(ref)
      }
      receipts.set(item.receipt,id)
    }
    unique.set(id,item)
  }
  for (const id of repeatedReceipts) issues.set(id,'Reconcile a Stripe receipt assigned to multiple orders.')
  for (const id of malformed) issues.set(id,'Verify malformed order evidence.')
  const ids=[...new Set([...unique.keys(),...issues.keys()])].sort()
  if (ids.length>1000) return {...result,alerts:['Review more than 1,000 orders in a separate rehearsal.']}
  for (const id of ids) {
    const item=unique.get(id)
    if (!item || issues.has(id)) continue
    const {order,payment}=item
    if (item.cancelled || item.reserved || order.stage!=='pending') {
      result.excluded.push(id)
      continue
    }
    const reason=checkEvidence(item,at)
    if (reason) {
      issues.set(id,reason)
      continue
    }
    if (quoteBatch(order.selection).service==='guaranteed' && payment==='captured') {
      const projected=projectBatchDeadline({
        service:'guaranteed',calendar:fictionalBatchCalendar,now,proofApprovedAt:item.proofApprovedAt,
        captureConfirmedAt:item.captureConfirmedAt,holdExpiresAt:item.holdExpiresAt ?? undefined,
      })
      if (!order.latestReleaseAt || !projected.latestReleaseAt || projected.status==='missed' ||
          Date.parse(order.latestReleaseAt)>Date.parse(projected.latestReleaseAt)) {
        issues.set(id,'Verify the Priority release cutoff before scheduling.')
        continue
      }
    }
    const pending:string[]=[]
    if (!order.proofApproved) pending.push('proof approval')
    if (payment!=='captured') pending.push(payment==='authorized' ? 'capture after authorization' : 'payment')
    if (item.validated===null || item.final===null) pending.push('final validation')
    if (order.earliestReleaseAt && Date.parse(order.earliestReleaseAt)>at) pending.push('release window')
    if (pending.length) result.forecast.push(forecast(item,'Awaiting '+pending.join(', ')+'.'))
    else candidates.push(item)
  }
  // An unmatched Economy row can still participate in alternative plans.
  // Closed windows and missing captures were removed before this last baseline check.
  const current=planBatches(candidates.map(item=>item.order),now)
  for (const row of current.rows) if (row.status==='held') issues.set(row.id,row.reason)
  result.ready=candidates.filter(item=>!issues.has(item.order.id))
  for (const alert of current.alerts) alerts.add(alert)
  for (const id of ids) {
    const reason=issues.get(id)
    if (!reason) continue
    result.held.push({id,reason})
    alerts.add(id+' · '+reason)
  }
  result.alerts=[...alerts].sort()
  return result
}
