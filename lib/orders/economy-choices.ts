import { z } from 'zod'
import { economyReminder, projectBatchDeadline, type BatchDeadline, type BatchDeadlineInput } from './batch-deadline'
import { batchOrderSchema, type BatchOrder } from './batch-planner'
import { quoteBatch, type BatchPolicy } from './batch-policy'

// Local staff rehearsal only. No persistence, delivery, billing or release adapter.
// The projection contains private estimates. Only use notification for customer copy.
export type EconomyInput = {
  order:BatchOrder
  policy:BatchPolicy
  calendar:BatchDeadlineInput['calendar']
  proofApprovedAt:string|null
  captureConfirmedAt:string|null
  holdExpiresAt:string
  now:string
  matched:boolean
  revenueCents:number
  individualCostCents:number|null
}

type Waiver = Readonly<{by:string; at:string; profitCents:number; feeCents:number}>
type Consent = Readonly<{at:string; feeCents:number; mailBy:string; latestReleaseAt:string}>
type Notice = Readonly<{kind:'early'|'staff'|'check-in'|'weekly'; at:string; dueAt:string; text:string}>
export type EconomyState = Readonly<{
  binding:string|null
  continuedAt:string|null
  matchedAt:string|null
  history:readonly Notice[]
  consent:Consent|null
  payment:Readonly<{at:string; receipt:string; expiresAt:string; amountCents:number}>|null
  paymentIssue:Readonly<{at:string; reason:'amount'|'receipt'|'expiry'}>|null
  cancellation:Readonly<{at:string; refundCents:number}>|null
  waiver:Waiver|null
}>

export const initialEconomy:EconomyState = Object.freeze({
  binding:null, continuedAt:null, matchedAt:null, history:Object.freeze([]),
  consent:null, payment:null, paymentIssue:null, cancellation:null, waiver:null,
})

export type EconomyAction =
  | {type:'continue'|'cancel'|'priority'; key:string; actor:{verified:boolean; tenant:string; customer:string}}
  | {type:'confirm'; key:string; receipt:string; expiresAt:string; amountCents:number}
  | {type:'waive'; key:string; actor:{verified:boolean; role:string; id:string}}
  | {type:'record'; key:string}
  | {type:'match'; key:string}

export type EconomyReview = {
  status:'held'|'waiting'|'matched'|'decision'|'payment'|'priority'|'cancelled'|'waived'
  deadline:BatchDeadline
  notification:string|null
  alert:string|null
  priority:BatchDeadline|null
  feeCents:number
  refundCents:number
  profitCents:number|null
  canWaive:boolean
  decisionKey:string|null
  continuedAt:string|null
  matchKey:string|null
  noticeKey:string|null
  pendingNotice:Notice|null
  history:readonly Notice[]
  nextReminderAt:string|null
  waiver:Waiver|null
  liveRelease:false
}

const cents = z.number().int().min(0).max(1_000_000_000)
const receipt = z.string().regex(/^SIM-[A-Z0-9-]{1,48}$/)
const dollars = (amount:number) => '$'+(amount/100).toFixed(2)

// Compare simulated snapshots locally. These keys never establish identity or
// provide authority. The actors and match come from the private rehearsal.
function bindingOf(input:EconomyInput) {
  const {order,proofApprovedAt,captureConfirmedAt,holdExpiresAt,revenueCents,calendar} = input
  return JSON.stringify([order.tenant,order.customer,order.id,order.revision,order.selection,order.quoteSignature,
    order.product,order.envelope,order.printMode,order.earliestReleaseAt,order.latestReleaseAt,
    proofApprovedAt,captureConfirmedAt,holdExpiresAt,revenueCents,calendar])
}

function currentOrder(input:EconomyInput) {
  const {order,policy,now,holdExpiresAt,matched,revenueCents} = input
  if (!batchOrderSchema.safeParse(order).success || !holdExpiresAt || typeof matched!=='boolean' ||
      !cents.safeParse(revenueCents).success || !order.proofApproved || !order.captureConfirmed ||
      order.approvedRevision!==order.revision || !order.mappingVerified || order.stage!=='pending' ||
      order.writtenApproved || order.portalApproved ||
      (order.latestReleaseAt && Date.parse(order.latestReleaseAt)<Date.parse(now)) ||
      (order.earliestReleaseAt && Date.parse(order.earliestReleaseAt)>Date.parse(now))) return false
  try {
    const quote = quoteBatch(order.selection,policy)
    return quote.service==='economy' && !quote.blockedReason && quote.feeCents===0 &&
      quote.signature===order.quoteSignature
  } catch (error) {
    if (error instanceof z.ZodError) return false
    throw error
  }
}

// Before consent, assume confirmation now. Recompute on the actual simulated
// confirmation and require the same feasible deadline, even across a cutoff.
function priorityPlan(input:EconomyInput, state:EconomyState) {
  const {now,calendar,proofApprovedAt,order} = input
  const plan = projectBatchDeadline({
    service:'guaranteed',proofApprovedAt,captureConfirmedAt:state.payment?.at??now,calendar,now,
  })
  if (!plan.latestReleaseAt || !plan.mailBy ||
      (order.latestReleaseAt && Date.parse(plan.latestReleaseAt)>Date.parse(order.latestReleaseAt))) return null
  return plan
}

// Each phase has one current event. On a time jump we skip missed events
// instead of replaying old messages. The check-in remains the weekly anchor.
function currentNotice(input:EconomyInput, deadline:BatchDeadline, priority:BatchDeadline|null) {
  const {now,revenueCents,policy} = input
  const {economyPhase,notifyAt,reviewAt,decisionAt,timeZone} = deadline
  let notice:Notice|null = null
  let nextAt:string|null = null
  if (economyPhase==='notice' && notifyAt) {
    notice = {kind:'early',dueAt:notifyAt,at:now,text:
      'We’re still looking for a compatible batch. We’ll check in by '+deadline.decisionOn+
      ' if we need more time. No additional fee applies.'}
  } else if (economyPhase==='staff' && reviewAt && deadline.alert) {
    notice = {kind:'staff',dueAt:reviewAt,at:now,text:deadline.alert}
  } else if (economyPhase==='decision' && decisionAt) {
    const period = economyReminder(decisionAt,now,timeZone)
    if (!period) return null
    const first = period.week===0
    const offer = priority ? 'pay '+dollars(policy.feeCents)+' for Priority' :
      'request review of Priority for '+dollars(policy.feeCents)
    const text = (first?'Economy check-in. ':'Weekly Economy reminder. ')+
      'We’ll keep looking for a compatible batch indefinitely, even if you don’t reply. '+
      'Continue waiting at no charge, '+offer+', or cancel for a full refund of '+dollars(revenueCents)+
      '. Review a new mailing date before you agree to Priority.'
    notice = {kind:first?'check-in':'weekly',dueAt:period.dueAt,at:now,text}
    nextAt = period.nextAt
  }
  return {notice,nextAt}
}

export function economyReview(input:EconomyInput, state:EconomyState):EconomyReview {
  const {policy,now,calendar,proofApprovedAt,captureConfirmedAt,holdExpiresAt,
    revenueCents,individualCostCents} = input
  const {cancellation,waiver,consent,payment,paymentIssue,continuedAt,matchedAt,history} = state
  const binding = bindingOf(input)
  const sameOrder = state.binding===binding
  const matched = input.matched || (sameOrder && matchedAt!==null)
  const deadline = projectBatchDeadline({
    service:'economy',calendar,proofApprovedAt,captureConfirmedAt,holdExpiresAt,matched,now,
    economyDays:policy.economyDays,
  })
  const held:EconomyReview = {
    status:'held',deadline:{...deadline,mayWait:false},notification:null,priority:null,decisionKey:null,
    continuedAt:null,matchKey:null,noticeKey:null,pendingNotice:null,history:[],nextReminderAt:null,
    alert:'Rob, review the order, proof, payment and schedule. All actions are paused.',
    canWaive:false,waiver:null,profitCents:null,feeCents:0,refundCents:0,liveRelease:false,
  }
  if (!sameOrder && (state.binding!==null || continuedAt || matchedAt || history.length || consent ||
      payment || paymentIssue || cancellation || waiver)) return held
  // Even a later scheduling hold must preserve a confirmed result. Never
  // present an uncertain fee as paid or invite a second capture attempt.
  const current = Date.parse(now)
  const last = history[history.length-1]
  if ((last && current<Date.parse(last.at)) || (continuedAt && current<Date.parse(continuedAt)) ||
      (matchedAt && current<Date.parse(matchedAt))) {
    return {...held,alert:'Reset this rehearsal before returning to an earlier date.'}
  }
  if (payment) {
    if (!consent || !receipt.safeParse(payment.receipt).success || payment.amountCents!==consent.feeCents ||
        !(current>=Date.parse(payment.at) && Date.parse(payment.at)>=Date.parse(consent.at) &&
          Date.parse(payment.at)<Date.parse(payment.expiresAt))) return held
    held.feeCents=payment.amountCents
  }
  if (cancellation) {
    if (cancellation.refundCents!==revenueCents || !(current>=Date.parse(cancellation.at))) return held
    held.refundCents=cancellation.refundCents
  }
  if (!currentOrder(input)) return held
  if (!deadline.economyPhase && !(matched && deadline.status==='unscheduled')) return held
  // Staff can still review earlier events when a later payment or schedule
  // needs attention, but only within the original current order.
  held.history=history
  held.continuedAt=continuedAt
  if (paymentIssue) return {...held,alert:'Rob, reconcile the Priority payment '+paymentIssue.reason+
    ' before proceeding. Do not attempt another charge.'}
  const profitCents = individualCostCents!==null && cents.safeParse(individualCostCents).success
    ? revenueCents-individualCostCents : null
  const base = {...held,profitCents,alert:null}
  if (cancellation) return {...base,status:'cancelled'}
  if (waiver) {
    if (current<Date.parse(waiver.at) || waiver.profitCents!==profitCents || matched) return held
    return {...base,status:'waived',waiver,
      alert:'Rob, plan individual processing. Written proof and separate portal approval are still required.'}
  }
  if (consent) {
    if (current<Date.parse(payment?.at??consent.at) || consent.feeCents!==policy.feeCents) return held
    const priority = priorityPlan(input,state)
    if (!priority || priority.mailBy!==consent.mailBy || priority.latestReleaseAt!==consent.latestReleaseAt) {
      return {...held,alert:'Rob, the Priority date changed. Review the payment and obtain new consent.'}
    }
    if (payment) return {...base,status:'priority',priority,alert:priority.alert}
    if (matched) return held
    return {...base,status:'payment',priority,decisionKey:JSON.stringify([binding,continuedAt,consent]),
      alert:'Rob, wait for confirmed Priority payment before planning this order.'}
  }
  if (matched) {
    return {...base,status:'matched',matchKey:matchedAt ? null : JSON.stringify([binding,'match',now])}
  }

  const decision = deadline.economyPhase==='decision'
  const priority = decision ? priorityPlan(input,state) : null
  const timing = currentNotice(input,deadline,priority)
  if (!timing) return held
  const {notice,nextAt} = timing
  const pendingNotice = notice && (!last || Date.parse(notice.dueAt)>Date.parse(last.dueAt)) ? notice : null
  const noticeKey = pendingNotice ? JSON.stringify([binding,pendingNotice.kind,pendingNotice.dueAt]) : null
  const preview = pendingNotice??(notice && last?.dueAt===notice.dueAt ? last : null)
  const notification = preview && preview.kind!=='staff' ? preview.text : null
  const canWaive = profitCents!==null && profitCents>0 && policy.feeCents>0
  const decisionKey = decision || canWaive ? JSON.stringify([binding,continuedAt,notice?.dueAt,
    decision,profitCents,priority?.mailBy,priority?.latestReleaseAt]) : null
  return {...base,status:decision?'decision':'waiting',deadline,notification,priority,canWaive,
    decisionKey,alert:deadline.alert,noticeKey,pendingNotice,nextReminderAt:nextAt}
}

export function applyEconomyAction(input:EconomyInput, state:EconomyState, action:EconomyAction):EconomyState {
  const review = economyReview(input,state)
  const {now,order,policy} = input
  const {priority,profitCents,pendingNotice} = review
  const next = {...state,binding:bindingOf(input)}
  if (action.type==='record') {
    if (!pendingNotice || action.key!==review.noticeKey) return state
    const history = Object.freeze([...state.history,Object.freeze(pendingNotice)])
    return Object.freeze({...next,history})
  }
  if (action.type==='match') {
    if (!review.matchKey || action.key!==review.matchKey) return state
    return Object.freeze({...next,matchedAt:now})
  }
  if (!review.decisionKey || action.key!==review.decisionKey) return state
  if (action.type==='waive') {
    const {actor} = action
    if (!review.canWaive || profitCents===null || profitCents<=0 || actor?.verified!==true ||
        !['admin','super_admin'].includes(actor.role) || !actor.id?.trim()) return state
    const waiver = Object.freeze({by:actor.id,at:now,profitCents,feeCents:policy.feeCents})
    return Object.freeze({...next,waiver})
  }
  if (action.type==='confirm') {
    if (review.status!=='payment') return state
    const pause = (reason:'amount'|'receipt'|'expiry') =>
      Object.freeze({...next,paymentIssue:Object.freeze({at:now,reason})})
    if (!receipt.safeParse(action.receipt).success) return pause('receipt')
    if (action.amountCents!==state.consent?.feeCents) return pause('amount')
    // A separate simulated hold covers only the additional fee. Never extend
    // the original authorization or treat consent alone as a successful capture.
    const confirmation = projectBatchDeadline({
      service:'guaranteed',calendar:input.calendar,proofApprovedAt:input.proofApprovedAt,
      now,captureConfirmedAt:now,holdExpiresAt:action.expiresAt,
    })
    if (!action.expiresAt || !confirmation.latestReleaseAt ||
        confirmation.latestReleaseAt!==priority?.latestReleaseAt) return pause('expiry')
    const payment = Object.freeze({at:now,receipt:action.receipt,expiresAt:action.expiresAt,amountCents:action.amountCents})
    return Object.freeze({...next,payment})
  }
  const {actor} = action
  if (review.status!=='decision' || actor?.verified!==true ||
      actor.tenant!==order.tenant || actor.customer!==order.customer) return state
  if (action.type==='continue') return state.continuedAt ? state : Object.freeze({...next,continuedAt:now})
  if (action.type==='cancel') {
    const cancellation = Object.freeze({at:now,refundCents:input.revenueCents})
    return Object.freeze({...next,cancellation})
  }
  if (action.type==='priority' && priority?.mailBy && priority.latestReleaseAt) {
    const consent = Object.freeze({at:now,feeCents:policy.feeCents,
      mailBy:priority.mailBy,latestReleaseAt:priority.latestReleaseAt})
    return Object.freeze({...next,consent})
  }
  return state
}
