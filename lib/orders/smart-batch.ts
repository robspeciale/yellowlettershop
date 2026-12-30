import { batchTargets, compatibleKey, planBatches } from './batch-planner'
import { defaultBatchPolicy, quoteBatch } from './batch-policy'
import { costRun, type SmartCosts } from './smart-cost'
import { prepareQueue, type SmartOrder } from './smart-ready'

export type SmartInput = { now:string; orders:SmartOrder[]; costs:SmartCosts }
type Run = ReturnType<typeof costRun> & {
  ids:string[]; quantity:number; printShort:number; postalShort:number; cutoff:string|null
}
export type Option = {
  key:string; runs:Run[]; waiting:string[]; servedCents:number|null; contributionCents:number|null
  savingsCents:number|null; issues:string[]; stranded:number; waitingDays:number; misses:number; selectable:boolean
}
export type Decision = {
  snapshot:string; key:string; action:'select'|'defer'; reason:string; ids:string[]; at:string
}

const id = (item:SmartOrder)=>item.order.id
const quantity = (item:SmartOrder)=>item.order.selection.quantity
const sortBySize = (a:SmartOrder,b:SmartOrder)=>quantity(a)-quantity(b) ||
  Date.parse(a.queuedAt)-Date.parse(b.queuedAt) || id(a).localeCompare(id(b))
const sum = (items:SmartOrder[])=>items.reduce((n,item)=>n+quantity(item),0)
const sortedIds = (items:SmartOrder[])=>items.map(id).sort()
const day = 86_400_000

// Only compare whole orders that could start together at the same instant.
function constraints(items:SmartOrder[]) {
  return new Map(items.map(({order})=>{
    const quote=quoteBatch(order.selection)
    return [order.id,{
      pool:quote.eligible?compatibleKey(order):order.id,
      economy:quote.service==='economy',
    }] as const
  }))
}
type Constraints = ReturnType<typeof constraints>

// The exhaustive search is bounded by the seventh Bell number (877) for
// six orders plus the waiting set. Larger queues get a limited strategy comparison.
function partitions(items:SmartOrder[], rules:Constraints, visit:(runs:SmartOrder[][])=>void) {
  const groups:SmartOrder[][]=[]
  function add(index:number) {
    if(index===items.length) return visit(groups)
    const item=items[index]
    const rule=rules.get(id(item))!
    for(const group of groups) {
      if(rules.get(id(group[0]))!.pool!==rule.pool || sum(group)+quantity(item)>1_000_000) continue
      group.push(item)
      add(index+1)
      group.pop()
    }
    groups.push([item])
    add(index+1)
    groups.pop()
    if(rule.economy) add(index+1)
  }
  add(0)
}

function smallFirst(items:SmartOrder[], rules:Constraints) {
  const pools=new Map<string,SmartOrder[]>()
  const runs:SmartOrder[][]=[]
  for(const item of items) {
    const {pool}=rules.get(id(item))!
    const pending=pools.get(pool)??[]
    // Try small + small before considering any ready larger run.
    const target=item.order.selection.mailClass==='standard'?250:500
    if(quantity(item)>=target && pending.length===0) runs.push([item])
    else if(sum(pending)+quantity(item)>1_000_000) runs.push([item])
    else {
      pending.push(item)
      if(sum(pending)>=target) {
        runs.push(pending)
        pools.delete(pool)
      } else pools.set(pool,pending)
    }
  }
  for (const group of pools.values()) {
    if(sum(group)>=250 || group.some(o=>!rules.get(id(o))!.economy)) runs.push(group)
  }
  return runs
}

function evaluateRun(items:SmartOrder[], input:SmartInput):Run {
  const selection=items[0].order.selection
  const count=sum(items)
  const target=batchTargets(selection,count)
  const threshold=selection.mailClass==='standard'?defaultBatchPolicy.standardTarget:defaultBatchPolicy.firstClassTarget
  const deadlines=items.flatMap(({order})=>order.latestReleaseAt?[order.latestReleaseAt]:[])
  const cutoff=deadlines.sort((a,b)=>Date.parse(a)-Date.parse(b))[0]??null
  return {...costRun(items,input.costs,input.now),ids:sortedIds(items),quantity:count,
    printShort:target.printThresholdMet?0:250-count,
    postalShort:target.postalTargetMet?0:threshold-count,cutoff}
}

function rank(a:Option,b:Option) {
  const priority=(p:Option)=>p.selectable?0:p.issues.length===0?1:2
  return a.misses-b.misses || priority(a)-priority(b) ||
    (a.contributionCents!==null && b.contributionCents!==null ? b.contributionCents-a.contributionCents : 0) ||
    a.stranded-b.stranded || a.waitingDays-b.waitingDays ||
    a.runs.length-b.runs.length || a.key.localeCompare(b.key)
}

export function planQueue(input:SmartInput) {
  if(process.env.NODE_ENV==='production' || input.orders.length>1000) throw Error('Local rehearsal limit.')
  const {now,orders}=input
  if(orders.some(item=>item.order.tenant!=='SIM-YLS')) throw Error('Use only this fictional YLS queue.')
  const queue=prepareQueue(orders,now)
  const items=[...queue.ready].sort(sortBySize)
  const rules=constraints(items)
  const lookup=new Map(items.map(item=>[id(item),item]))
  const original=planBatches(items.map(item=>item.order),now)
  // A missed cutoff remains visible even though readiness removed that order.
  const held=new Set(queue.held.map(row=>row.id))
  const overdue=new Set(orders.filter(({order})=>held.has(order.id) && order.latestReleaseAt &&
    Date.parse(order.latestReleaseAt)<Date.parse(now)).map(id))
  const choices=new Map<string,Option>()
  const priced=new Map<string,Run>()
  const age=(item:SmartOrder)=>Math.floor((Date.parse(now)-Date.parse(item.queuedAt))/day)
  const partial=items.length>6
  function compare(groups:SmartOrder[][]) {
    const runs=groups.map(group=>{
      const key=sortedIds(group).join(',')
      if(!priced.has(key)) priced.set(key,evaluateRun(group,input))
      return priced.get(key)!
    }).sort((a,b)=>a.ids[0].localeCompare(b.ids[0]))
    const key=JSON.stringify(runs.map(run=>run.ids))
    const existing=choices.get(key)
    if(existing) return existing
    const assigned=runs.flatMap(run=>run.ids)
    const seen=new Set(assigned)
    const leftover=items.filter(item=>!seen.has(id(item)))
    const waiting=sortedIds(leftover)
    const delayed=leftover.filter(item=>!rules.get(id(item))!.economy).length
    const misses=overdue.size+delayed
    const issues=new Set(runs.flatMap(run=>run.issues))
    if(delayed) issues.add('Do not delay a ready order for another match.')
    if(overdue.size) issues.add('Escalate missed release deadlines to Rob.')
    if(seen.size!==assigned.length) issues.add('Duplicate order assignment.')
    for(const run of runs) {
      if(run.printShort && run.ids.every(ref=>rules.get(ref)!.economy)) {
        issues.add('Below the print target. Keep Economy waiting unless a separate exception is approved.')
      }
      if(run.contributionCents!==null && run.contributionCents<0) issues.add('Review the projected loss with Rob.')
    }
    if(queue.held.length) issues.add('Review held orders and refresh this queue first.')
    const servedCents=runs.some(run=>run.contributionCents===null)?null:
      runs.reduce((n,run)=>n+run.contributionCents!,0)
    const option:Option={key,runs,waiting,servedCents,contributionCents:waiting.length?null:servedCents,
      savingsCents:null,issues:[...issues],stranded:waiting.length,
      waitingDays:leftover.reduce((n,item)=>n+age(item),0),misses,
      selectable:runs.length>0 && servedCents!==null && !issues.size}
    choices.set(key,option)
    return option
  }
  const baseline=compare(original.groups.map(group=>group.ids.map(ref=>lookup.get(ref)!)))
  const greedy=compare(smallFirst(items,rules))
  const standalone=compare(items.map(item=>[item]))
  compare(items.filter(item=>!rules.get(id(item))!.economy).map(item=>[item]))
  if(!partial) partitions(items,rules,compare)
  const all=[...choices.values()].sort(rank)
  for(const option of all) {
    if(option.contributionCents!==null && baseline.contributionCents!==null && !option.misses && !held.size) {
      option.savingsCents=option.contributionCents-baseline.contributionCents
    }
  }
  const recommended=all.find(o=>o.selectable)??baseline
  // Include the small-only comparison even if a combined run ranked higher.
  const smallOnly=all.find(o=>o.runs.some(run=>run.ids.length>1 &&
    run.ids.every(ref=>quantity(lookup.get(ref)!)<250)))
  const alternatives=[...new Set([greedy,smallOnly,standalone,...all])]
    .filter((o):o is Option=>!!o && o!==recommended && o!==baseline).slice(0,10)
  const alerts=[...new Set([...queue.alerts,...original.alerts])]
  if(partial) alerts.push('Only selected strategies compared. Review larger queues manually.')
  if(recommended.waiting.length) alerts.push('Waiting for a compatible match. No extra fee or automatic release.')
  if(!recommended.selectable) alerts.push('Review evidence and costs manually. No selection is available.')
  // Exact local snapshot, never a release token. Sorting keeps reorder-only refreshes stable.
  const snapshot=JSON.stringify({now,orders:[...orders].sort((a,b)=>id(a).localeCompare(id(b))),
    costs:{...input.costs,qualifications:[...input.costs.qualifications].sort()}})
  const ready=items.map(item=>({id:id(item),submitted:item.submitted,validated:item.validated!,final:item.final!}))
  return {...queue,ready,snapshot,baseline,recommended,alternatives,alerts,
    partial,compared:all.length,liveRelease:false as const}
}

// Session-only staff exercise. The caller supplies the current queue, never an accepted run payload.
export function reviewQueue(input:SmartInput,snapshot:string,key:string,action:'select'|'defer',
  reason:string,history:Decision[]) {
  const reject=(message:string)=>({ok:false,message,history})
  if(!['select','defer'].includes(action) || !reason.trim() || reason.trim().length>300) {
    return reject('Record a reason of 1 to 300 characters.')
  }
  const current=planQueue(input)
  if(current.snapshot!==snapshot) return reject('The queue changed. Recalculate before reviewing.')
  const choice=[current.recommended,current.baseline,...current.alternatives].find(item=>item.key===key)
  if(!choice || (action==='select' && !choice.selectable)) return reject('Review the current plan and unresolved costs.')
  const ids=action==='select'?choice.runs.flatMap(run=>run.ids):[]
  if(history.some(row=>row.action==='select' && row.ids.some(ref=>ids.includes(ref)))) {
    return reject('An order was already selected in this rehearsal.')
  }
  if(history.some(row=>row.snapshot===snapshot && row.key===key && row.action===action)) {
    return reject('This review is already recorded.')
  }
  const entry={snapshot,key,action,reason:reason.trim(),ids,at:input.now}
  return {ok:true,message:action==='select'?'Selection recorded for staff review only.':'Review deferred.',
    history:[...history,entry]}
}
