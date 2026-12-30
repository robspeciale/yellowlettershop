import { z } from 'zod'
import { batchSelection, defaultBatchPolicy, quoteBatch, type BatchPolicy, type BatchSelection } from './batch-policy'
import { estimatePostage } from './postage-estimate'

const id = z.string().regex(/^SIM-[A-Z0-9-]{1,48}$/)
const timestamp = z.string().datetime().refine(s=>Number.isFinite(Date.parse(s)) &&
  new Date(s).toISOString().slice(0,10)===s.slice(0,10))
const orderSchema = z.object({
  id, tenant:id, customer:id, selection:batchSelection, quoteSignature:z.string(),
  // Keep production constraints separate from customer artwork and addresses.
  product:id, envelope:id, printMode:z.enum(['4/4','4/1','1/1']),
  revision:z.number().int().positive(), approvedRevision:z.number().int().positive(),
  proofApproved:z.boolean(), captureConfirmed:z.boolean(), mappingVerified:z.boolean(),
  writtenApproved:z.boolean(), portalApproved:z.boolean(),
  stage:z.enum(['pending','printing','mailed']),
  earliestReleaseAt:timestamp.nullable(), latestReleaseAt:timestamp.nullable(),
  economyReviewAt:timestamp.nullable().optional(),
  economyDecisionAt:timestamp.nullable().optional(),
}).strict()
export { orderSchema as batchOrderSchema }
export type BatchOrder = z.infer<typeof orderSchema>

export function demoBatchOrder(ref:string, input:BatchSelection, policy=defaultBatchPolicy):BatchOrder {
  const selection = batchSelection.parse(input)
  return orderSchema.parse({
    id:ref, tenant:'SIM-YLS', customer:ref, selection, quoteSignature:quoteBatch(selection,policy).signature,
    product:selection.format==='letter'?'SIM-YELLOW-LETTER':'SIM-POSTCARD',
    envelope:selection.format==='letter'?'SIM-IVORY-A6':'SIM-NONE', printMode:'4/4',
    revision:1, approvedRevision:1, proofApproved:true, captureConfirmed:true, mappingVerified:true,
    writtenApproved:false, portalApproved:false, stage:'pending',
    earliestReleaseAt:null, latestReleaseAt:null,
  })
}

// These are quantity tests only. They never select or promise a postal discount.
export function batchTargets(input:BatchSelection, quantity:number, policy=defaultBatchPolicy) {
  const selection = batchSelection.parse({...input,quantity})
  const standard = selection.mailClass==='standard'
  return {
    printThresholdMet:quantity>=250,
    letterThresholdProvisional:selection.format==='letter',
    postalTargetMet:quantity>=(standard?policy.standardTarget:policy.firstClassTarget),
    postalReviewRequired:true as const,
    // Redstone co-mingling is independent of the YLS decision to combine print orders.
    commingleCandidate:standard && selection.method!=='forever' && selection.tracking!=='isolated',
  }
}

export function postcardPrintCents(format:BatchSelection['format'],quantity:number) {
  if (format==='letter') return null
  // Read only the independent print component, without changing eligibility or mail class.
  const check = estimatePostage(quantity,{format,mailClass:'first_class',eligibility:'full_rate'})
  return check.status==='estimate' ? check.print?.totalCents??null : null
}

type Status = 'held'|'waiting'|'scheduled'|'printing'|'mailed'
type Row = Pick<BatchOrder,'id'|'tenant'|'customer'|'revision'|'quoteSignature'> & {
  status:Status;reason:string;selectionKey:string;stage:BatchOrder['stage']
}
type Group = ReturnType<typeof batchTargets> & {ids:string[];quantity:number;latestReleaseAt:string|null}

export function compatibleKey(order:BatchOrder) {
  const {selection:s} = order
  return JSON.stringify([order.product,order.envelope,order.printMode,s.format,s.stock,s.finishing,s.mailClass,s.method])
}

export function planBatches(input:BatchOrder[], now:string, policy:BatchPolicy=defaultBatchPolicy) {
  const at = Date.parse(timestamp.parse(now))
  const orders = z.array(orderSchema).max(1000).parse(input)
  const rows:Row[] = []
  const groups:Group[] = []
  const alerts:string[] = []
  const pools = new Map<string,BatchOrder[]>()
  const seen = new Set<string>()
  const duplicates = new Set<string>()
  for (const order of orders) {
    if (seen.has(order.id)) duplicates.add(order.id)
    seen.add(order.id)
  }

  function record(order:BatchOrder,status:Status,reason:string) {
    const {id,tenant,customer,revision,quoteSignature}=order
    rows.push({id,tenant,customer,revision,quoteSignature,status,reason,
      selectionKey:JSON.stringify(order.selection),stage:order.stage})
    if (status==='held') alerts.push(id+' · '+reason)
    if (status==='waiting' && order.economyReviewAt && order.economyDecisionAt &&
        at>=Date.parse(order.economyReviewAt) && at<Date.parse(order.economyDecisionAt) &&
        quoteBatch(order.selection,policy).service==='economy') {
      alerts.push(id+' · Rob, review the unmatched Economy order. No added fee or automatic release.')
    }
  }

  for (const order of orders) {
    const quote = quoteBatch(order.selection,policy)
    const held = (reason:string)=>record(order,'held',reason)
    const latest = order.latestReleaseAt ? Date.parse(order.latestReleaseAt) : null
    const earliest = order.earliestReleaseAt ? Date.parse(order.earliestReleaseAt) : null
    if (duplicates.has(order.id)) held('Resolve the duplicate order reference.')
    else if (quote.blockedReason) held(quote.blockedReason)
    else if (quote.service==='choose' || order.quoteSignature!==quote.signature) {
      held('Confirm the current service and exact fee before checkout.')
    } else if (!order.proofApproved || !order.captureConfirmed || order.revision!==order.approvedRevision) {
      held('Verify current proof approval and subsequent successful payment capture.')
    } else if (order.stage!=='pending') {
      if (order.writtenApproved && order.portalApproved) record(order,order.stage,'Simulated production update.')
      else held('Check written proof approval and separate portal approval.')
    } else if (order.writtenApproved || order.portalApproved) {
      held('Check existing supplier approvals before regrouping an order.')
    } else if (quote.service==='guaranteed' && latest===null) held('Calculate the safe release deadline.')
    else if (latest!==null && (latest<at || (earliest!==null && earliest>latest))) {
      held('Release window missed or impossible. Escalate immediately to Rob.')
    } else if (quote.service==='economy' && (!order.economyReviewAt || !order.economyDecisionAt ||
        Date.parse(order.economyReviewAt)>Date.parse(order.economyDecisionAt))) {
      held('Rob, verify the Economy review and check-in dates before matching.')
    } else if (earliest!==null && earliest>at) {
      record(order,'waiting','Release window has not opened. Do not combine yet.')
    } else if (quote.service==='economy' && !order.mappingVerified) {
      held('Verify combined artwork and list mapping before planning a shared run.')
    } else {
      // Only orders that can run together right now enter a compatibility pool.
      // A production order can span customers, never their proofs or tracking views.
      const key = quote.eligible && order.mappingVerified ? compatibleKey(order) : order.id
      const pool = pools.get(key)??[]
      pool.push(order)
      pools.set(key,pool)
    }
    if (order.stage==='pending' && latest!==null && latest>=at && latest-at<=86_400_000) {
      alerts.push(order.id+' · Rob, check the approaching release cutoff. Do not wait for another order.')
    }
  }

  // A limit on this rehearsal must not make a guaranteed order wait for a
  // companion. Separate whole orders. Never split one order or its invoice.
  const runs:BatchOrder[][] = []
  for (const pool of pools.values()) {
    const count=pool.reduce((sum,o)=>sum+o.selection.quantity,0)
    if (count<=1_000_000) runs.push(pool)
    else {
      alerts.push('Rob, review a group beyond the simulation limit. Plan time-sensitive orders separately.')
      runs.push(...pool.map(order=>[order]))
    }
  }
  for (const pool of runs) {
    const quantity = pool.reduce((sum,o)=>sum+o.selection.quantity,0)
    const targets = batchTargets(pool[0].selection,quantity,policy)
    const scheduled = pool.some(order=>quoteBatch(order.selection,policy).service!=='economy')
    // Priority and regular orders can carry compatible small jobs but never
    // wait for more work.
    if (!scheduled && (pool.length===1 || !targets.printThresholdMet)) {
      for (const order of pool) record(order,'waiting','Waiting for a compatible print run. No additional fee.')
      continue
    }
    const deadlines = pool.flatMap(o=>o.latestReleaseAt?[o.latestReleaseAt]:[])
    const latestReleaseAt = deadlines.sort((a,b)=>Date.parse(a)-Date.parse(b))[0]??null
    groups.push({...targets,ids:pool.map(o=>o.id).sort(),quantity,latestReleaseAt})
    for (const order of pool) record(order,'scheduled','Scheduled locally. Postal qualification and manual release remain pending.')
  }
  return {groups,rows,alerts,liveRelease:false as const}
}

// Never expose batch membership, combined counts, costs, designs or list references.
export function customerBatchStatus(scope:{tenant:string;customer:string}, order:BatchOrder, row:Row) {
  if (scope?.tenant!==order.tenant || scope.customer!==order.customer || row.id!==order.id ||
      row.tenant!==order.tenant || row.customer!==order.customer || row.revision!==order.revision ||
      row.quoteSignature!==order.quoteSignature || row.stage!==order.stage ||
      row.selectionKey!==JSON.stringify(batchSelection.parse(order.selection))) return null
  return {
    id:order.id,quantity:order.selection.quantity,status:row.status,
    tracking:row.status==='mailed' && order.selection.tracking!=='none' ? 'TRACK-'+order.id : null,
  }
}

const cents = z.number().int().min(0).max(1_000_000_000)
const costSchema = z.object({
  ids:z.array(id).min(1).max(1000), revenueCents:cents, standaloneCents:cents, actualCents:cents,
}).strict()
type GroupCost = z.infer<typeof costSchema>

// Only independently supplied synthetic amounts. Never infer savings from quantity.
export function batchMetrics(groups:Pick<Group,'ids'>[], costs:GroupCost[]) {
  const amounts = z.array(costSchema).max(1000).parse(costs)
  const key = (ids:string[])=>JSON.stringify([...ids].sort())
  const expected = new Set(groups.map(group=>key(group.ids)))
  const ids = groups.flatMap(g=>g.ids)
  if (amounts.length!==groups.length || ids.length!==new Set(ids).size) throw Error('Check the production groups.')
  const summary = {orders:ids.length,batchedOrders:0,groups:groups.length,
    unbatchedCents:0,savingsCents:0,marginCents:0,losses:0,alerts:[] as string[]}
  for (const cost of amounts) {
    if (!expected.delete(key(cost.ids))) throw Error('Each production group needs one cost record.')
    if (cost.ids.length>1) {
      summary.batchedOrders+=cost.ids.length
      summary.savingsCents+=cost.standaloneCents-cost.actualCents
    } else summary.unbatchedCents+=cost.actualCents
    summary.marginCents+=cost.revenueCents-cost.actualCents
    if (cost.actualCents>cost.revenueCents) {
      summary.losses++
      summary.alerts.push('Rob, review the projected loss on '+cost.ids.join(', ')+'.')
    }
  }
  return summary
}
