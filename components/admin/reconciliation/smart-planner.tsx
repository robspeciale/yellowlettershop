'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { defaultBatchPolicy } from '@/lib/orders/batch-policy'
import { demoQueue } from '@/lib/orders/smart-batch-demo'
import { planQueue, reviewQueue, type Decision, type Option } from '@/lib/orders/smart-batch'
import { money } from '@/lib/reconciliation/contract'
import { SharedReservations } from './shared-reservations'

type Queue = ReturnType<typeof planQueue>
type Scenario = Parameters<typeof demoQueue>[0]
type Review = {entry:Decision; caption:string}
const scenarios = {
  standard:'Standard · small and large orders',
  pending:'Standard · pending order',
  validated:'Standard · all orders ready',
  first:'First Class · small and large orders',
} satisfies Record<Scenario,string>
const selectStyle='block h-10 w-full rounded-md border bg-background px-2 text-base font-normal focus-visible:ring-2 focus-visible:ring-ring sm:text-sm'
const count=(n:number)=>n.toLocaleString('en-US')
const amount=(n:number|null)=>n===null?'Pending review':n<0?'-'+money(-n):money(n)
const eastern=(date:string)=>new Date(date).toLocaleString('en-US',{
  timeZone:'America/New_York',month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short',
})
const quantities=(option:Option)=>option.runs.map(run=>count(run.quantity)).join(' / ') || 'Wait'

function Orders({queue}:{queue:Queue}) {
  const {ready,forecast,held,excluded}=queue
  const low=forecast.reduce((n,item)=>n+item.min,0)
  const high=forecast.reduce((n,item)=>n+item.max,0)
  return <section aria-label="Queue totals" className="space-y-3">
    <dl className="grid grid-cols-2 gap-3 rounded-lg bg-muted/50 p-4 sm:grid-cols-4">
      {[
        ['Submitted for ready orders',count(ready.reduce((n,item)=>n+item.submitted,0))],
        ['Validated',count(ready.reduce((n,item)=>n+item.validated,0))],
        ['Final ready pieces',count(ready.reduce((n,item)=>n+item.final,0))],
        ['Forecast only',low===high?count(low):count(low)+'–'+count(high)],
      ].map(([title,value])=><div key={title}><dt className="text-xs text-muted-foreground">{title}</dt>
        <dd className="mt-1 text-lg font-semibold tabular-nums">{value}</dd></div>)}
    </dl>
    {!ready.length && <p>No orders are ready for planning.</p>}
    {!!forecast.length && <div className="space-y-1">
      {forecast.map(item=><p key={item.id}><strong>{item.id}</strong> · {item.reason}</p>)}
      <p className="text-muted-foreground">Unvalidated lists assume 5–15% loss. Forecasts contribute no pieces or revenue to this plan.</p>
    </div>}
    <details>
      <summary className="cursor-pointer font-medium focus-visible:ring-2 focus-visible:ring-ring">
        Order counts · {ready.length} ready · {held.length} held · {excluded.length} excluded
      </summary>
      <ul className="mt-2 space-y-1 tabular-nums">
        {ready.map(row=><li key={row.id}>{row.id} · {count(row.submitted)} submitted · {count(row.validated)} validated · {count(row.final)} final</li>)}
        {held.map(row=><li key={row.id}>{row.id} · On hold · {row.reason}</li>)}
        {excluded.map(id=><li key={id}>{id} · Excluded</li>)}
      </ul>
    </details>
    {!!queue.alerts.length && <ul className="space-y-1 rounded-lg bg-amber-50 p-3 text-amber-950">
      {queue.alerts.map(alert=><li key={alert}>{alert}</li>)}
    </ul>}
  </section>
}

function Summary({label,plan}:{label:string;plan:Option}) {
  return <div className="min-w-0 space-y-1">
    <h4 className="font-semibold">{label}</h4>
    <p>{quantities(plan)} {plan.runs.length>0 && 'pieces'}</p>
    <p className="tabular-nums">Queue contribution · <strong>{amount(plan.contributionCents)}</strong></p>
    {plan.waiting.length>0 && <p>Planned runs only · {amount(plan.servedCents)}</p>}
    <p className="text-muted-foreground">{plan.stranded} waiting · {plan.waitingDays} total days waiting · {plan.misses} missed deadlines</p>
  </div>
}

function Run({run}:{run:Option['runs'][number]}) {
  return <li className="min-w-0 space-y-1 py-3">
    <div className="flex flex-wrap justify-between gap-1 font-semibold">
      <span>{run.ids.join(' + ')}</span>
      <span>{count(run.quantity)} pieces</span>
    </div>
    <p>{run.printShort?count(run.printShort)+' short of print target':'Print target met'} · {run.postalShort?
      count(run.postalShort)+' short of postal target':'Postal count met'}</p>
    <p>{run.cutoff?'Release cutoff · '+eastern(run.cutoff):'No fixed release cutoff'}</p>
    {run.qualified && <p>Simulated postal qualification verified for this run.</p>}
    {run.review.map(message=><p key={message}>{message}</p>)}
    <details className="text-muted-foreground">
      <summary className="cursor-pointer focus-visible:ring-2 focus-visible:ring-ring">
        Run contribution · {amount(run.contributionCents)}
      </summary>
      <dl className="mt-2 space-y-1 tabular-nums">
        {[
          ['Revenue',amount(run.revenueCents)],['Printing',amount(run.printCents)],
          ['Print minimum included',amount(run.adjustmentCents)],['Postage',amount(run.postageCents)],
          ['Rounding adjustment',amount(run.roundingAdjustmentCents)],['Setup',amount(run.setupCents)],
          ['Extra templates',amount(run.templateCents)],['Validation',amount(run.validationCents)],
          ['Processing',amount(run.processingCents)],['Other variable costs',amount(run.otherCents)],
        ].map(([label,value])=><div key={label} className="flex flex-wrap justify-between gap-x-2">
          <dt>{label}</dt><dd>{value}</dd>
        </div>)}
      </dl>
    </details>
  </li>
}

function options({recommended,baseline,alternatives}:Queue) {
  const same=recommended.key===baseline.key
  return [
    {label:same?'Recommended · current plan':'Recommended',plan:recommended},
    ...(same?[]:[{label:'Current plan',plan:baseline}]),
    ...alternatives.map((plan,index)=>({label:'Alternative '+(index+1),plan})),
  ]
}

function Comparison({scenario,reviews,record}:{
  scenario:Scenario; reviews:Review[]; record:(reviews:Review[])=>void
}) {
  const calculate=()=>planQueue(demoQueue(scenario))
  const [queue,setQueue]=useState(calculate)
  const [index,setIndex]=useState(0)
  const [reason,setReason]=useState('')
  const [notice,setNotice]=useState({ok:true,message:''})
  const choices=options(queue)
  const {label,plan}=choices[index]
  const postalTarget=scenario==='first'?defaultBatchPolicy.firstClassTarget:defaultBatchPolicy.standardTarget
  const history=reviews.map(row=>row.entry)
  const assigned=new Set(history.filter(row=>row.action==='select').flatMap(row=>row.ids))
  const conflict=plan.runs.some(run=>run.ids.some(id=>assigned.has(id)))
  const deferred=history.some(row=>row.snapshot===queue.snapshot && row.key===plan.key && row.action==='defer')
  const canCompare=plan.contributionCents!==null && queue.baseline.contributionCents!==null
  function inspect(next:number) {
    setIndex(next)
    setReason('')
    setNotice({ok:true,message:''})
  }
  function decide(action:Decision['action']) {
    const result=reviewQueue(demoQueue(scenario),queue.snapshot,plan.key,action,reason,history)
    if (result.ok) {
      const entry=result.history[result.history.length-1]
      record([...reviews,{entry,caption:[scenarios[scenario],label,quantities(plan)].join(' · ')}])
      setReason('')
    }
    setNotice({ok:result.ok,message:result.message})
  }
  return <>
    <Orders queue={queue}/>
    <section aria-label="Plan comparison" className="space-y-3 border-t pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{queue.compared} plans compared{queue.partial?' · Limited search':''}</h3>
        <Button type="button" variant="outline" size="sm" onClick={()=>{
          setQueue(calculate())
          inspect(0)
          setNotice({ok:true,message:'Queue recalculated. Previous decisions remain in effect.'})
        }}>Recalculate</Button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {plan.key!==queue.baseline.key && <Summary label="Current plan" plan={queue.baseline}/>}
        <Summary label={label} plan={plan}/>
        {plan.key===queue.baseline.key && plan.key!==queue.recommended.key &&
          <Summary label="Recommended" plan={queue.recommended}/>}
        {plan.key===queue.baseline.key && plan.key===queue.recommended.key &&
          <p>The current plan matches the recommendation. Choose an alternative below to compare the runs.</p>}
      </div>
      <p className="text-muted-foreground">Estimates cover the ready queue. Each quantity represents one run.
        Compare savings only when both plans serve every ready order and all costs are known.</p>
    </section>
    <div className="grid min-w-0 items-start gap-4 lg:grid-cols-2">
      <section aria-label="Proposed runs" className="min-w-0 space-y-2">
        <label className="block space-y-1.5 font-medium">Plan to review
          <select className={selectStyle} value={index} onChange={e=>inspect(Number(e.target.value))}>
            {choices.map((entry,i)=><option key={entry.plan.key} value={i}>{entry.label} · {quantities(entry.plan)}</option>)}
          </select>
        </label>
        <ul className="divide-y">{plan.runs.map(run=><Run key={run.ids.join(',')} run={run}/>)}</ul>
        {!!plan.waiting.length && <p>Waiting for a compatible match · {plan.waiting.join(', ')}</p>}
        <p className="text-xs leading-5 text-muted-foreground">Print target · 250 pieces. Postal target · {postalTarget} pieces.
          Postal discounts require separate qualification. The print minimum is independent of customer fees.</p>
      </section>
      <section aria-label="Staff decision" className="min-w-0 space-y-3 rounded-lg border p-4">
        <div aria-live="polite" className="space-y-1">
          <h4 className="font-semibold">{label}</h4>
          <p>Savings against current plan · <strong>{canCompare?amount(plan.savingsCents):'Pending review'}</strong></p>
          {plan.issues.map(issue=><p key={issue}>{issue}</p>)}
          {conflict && <p>Already selected orders cannot be reassigned in this simulation.</p>}
          {deferred && <p>Deferral recorded for this plan.</p>}
        </div>
        <label className="block space-y-1.5 font-medium">Decision reason
          <Input value={reason} maxLength={300} required autoComplete="off" placeholder="Use fictional details only"
            onChange={e=>{setReason(e.target.value);setNotice({ok:true,message:''})}}/>
        </label>
        <div className="flex flex-wrap gap-2">
          <Button type="button" disabled={!reason.trim() || !plan.selectable || conflict}
            onClick={()=>decide('select')}>Select plan</Button>
          <Button type="button" variant="outline" disabled={!reason.trim() || deferred || conflict}
            onClick={()=>decide('defer')}>Defer review</Button>
        </div>
        <p className="text-xs leading-5 text-muted-foreground">Manual review only. Selection cannot charge, approve, change prices or submit a job.</p>
        {notice.message && <p role={notice.ok?'status':'alert'}>{notice.message}</p>}
      </section>
    </div>
  </>
}

// Keep reservations across the pending and validated versions of the same jobs.
// The guarded Batching panel unmounts this session on loss of staff access.
export function SmartPlanner({active,shared=false}:{active:boolean;shared?:boolean}) {
  const [scenario,change]=useState<Scenario>('standard')
  const [reviews,record]=useState<Review[]>([])
  if (!active || process.env.NODE_ENV==='production') return null
  // The disposable staff rehearsal opts in explicitly. Never mix the practice
  // queue's in-memory selections with the shared database's accepted orders.
  if (shared) return <SharedReservations/>
  return <section aria-label="Smart Batch Planner" className="min-w-0 space-y-4 rounded-xl border bg-card p-4 shadow-sm sm:p-5">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="space-y-1">
        <h3 className="text-base font-semibold">4 × 6 postcard queue</h3>
        <p className="text-muted-foreground">Fictional YLS orders and Stripe payments. These examples use fixed batching rules.</p>
      </div>
      <label className="min-w-0 space-y-1.5 font-medium">Queue scenario
        <select className={selectStyle} value={scenario} onChange={e=>change(e.target.value as Scenario)}>
          {Object.entries(scenarios).map(([key,label])=><option key={key} value={key}>{label}</option>)}
        </select>
      </label>
    </div>
    <Comparison key={scenario} scenario={scenario} reviews={reviews} record={record}/>
    <section aria-label="Local decisions" className="space-y-2 border-t pt-3">
      <h4 className="font-semibold">Local decisions ({reviews.length})</h4>
      <p className="text-muted-foreground">Decisions stay across these examples. Reloading or leaving Batching clears them.</p>
      <ol className="space-y-2">{reviews.map(({entry,caption},i)=><li key={i}>
        <strong>{entry.action==='defer'?'Deferred':'Selected'}</strong> · {eastern(entry.at)}
        <p>{caption}</p>
        {entry.ids.length>0 && <p>{entry.ids.join(', ')}</p>}<p>{entry.reason}</p>
      </li>)}</ol>
    </section>
  </section>
}
