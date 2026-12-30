'use client'

import { useEffect, useMemo, useState } from 'react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { money } from '@/lib/reconciliation/contract'
import { defaultBatchPolicy, quoteBatch, type BatchPolicy, type BatchSelection } from '@/lib/orders/batch-policy'
import { customerBatchStatus, demoBatchOrder, planBatches } from '@/lib/orders/batch-planner'
import { fictionalBatchCalendar, projectBatchDeadline } from '@/lib/orders/batch-deadline'
import { applyEconomyAction, economyReview, initialEconomy, type EconomyState } from '@/lib/orders/economy-choices'
import { StaffPlanning, type BatchScenario, initialScenario } from './batching-staff'
import { CustomerEconomy, StaffEconomy, type EconomyProps } from './economy'
import { SmartPlanner } from './smart-planner'

const services = {
  economy:'Economy',guaranteed:'Priority',individual:'Individual processing',
  regular:'Regular processing',choose:'Choose a service',
}
const statuses = {held:'On hold',waiting:'Waiting for a match',scheduled:'Scheduled',printing:'Printing',mailed:'Mailed'}
const initial:BatchSelection = {
  format:'letter',quantity:150,mailClass:'first_class',stock:'canary / ivory A6',finishing:'quarter-fold',
  tracking:'none',method:'indicia',service:null,
}

const fields = {
  format:{label:'Product',options:{letter:'Yellow Letter','4x6':'4 × 6 postcard','5x7':'5 × 7 postcard',
    '6x9':'6 × 9 postcard','6x11':'6 × 11 postcard'}},
  mailClass:{label:'Mail class',options:{first_class:'First-Class',standard:'Standard'}},
  method:{label:'Postage method',options:{indicia:'Indicia',stamp:'Regular stamp',forever:'Forever stamp'}},
  tracking:{label:'YLS Mail Tracking',options:{none:'Off',shared:'Private tracking within a batch',isolated:'Isolated tracking'}},
}

function CustomerPreview({selection,quantity,update,policy,scenario,choices}:{
  selection:BatchSelection
  quantity:string
  update:(change:Partial<BatchSelection>,amount?:string)=>void
  policy:BatchPolicy
  scenario:ReturnType<typeof simulate>
  choices:EconomyProps|null
}) {
  const {quote,projection,status}=scenario
  const choose=quote?.eligible && selection.quantity<policy.threshold
  return <div className="space-y-4">
    <section aria-label="Pricing preview" className="space-y-2 rounded-xl border bg-muted/40 p-4">
      <h3 className="font-semibold">Small-order pricing</h3>
      <p>Under {policy.threshold} pieces, eligible orders can wait for a compatible mailing at no extra charge.
        We’ll check in on business day {policy.economyDays} and remind you weekly while you wait.
        Economy keeps looking for a match indefinitely without a reply.</p>
      <p>Priority costs {money(policy.feeCents)} for mailing within three business days after proof approval and confirmed payment.</p>
      <p>Forever stamps and isolated tracking require individual processing.
        The fee for individual orders under {policy.threshold} pieces is {money(policy.feeCents)} once per order.
        At {policy.threshold} or more pieces, there is no small-order fee.</p>
    </section>
    <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[1.2fr_1fr]">
      <section aria-label="Order selection" className="min-w-0 space-y-4 rounded-xl border bg-card p-5 shadow-sm">
        <h3 className="font-semibold">Select mailing options</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1.5 font-medium">Pieces
            <Input type="number" value={quantity} min={1} max={1000000} step={1} onChange={e=>update({},e.target.value)}/>
          </label>
          {(Object.keys(fields) as (keyof typeof fields)[]).map(key=>
            <label className="min-w-0 space-y-1.5 font-medium" key={key}>{fields[key].label}
              <select className="block h-10 w-full rounded-md border bg-background px-2 text-base font-normal focus-visible:ring-2 focus-visible:ring-ring sm:text-sm"
                value={selection[key]} onChange={e=>update({[key]:e.target.value})}>
                {Object.entries(fields[key].options).map(([value,title])=><option key={value} value={value}>{title}</option>)}
              </select>
            </label>)}
        </div>
        {choose && <fieldset className="space-y-2">
          <legend className="font-medium">Processing service</legend>
          {(['economy','guaranteed'] as const).map(option=>
            <label key={option} className={cn('flex cursor-pointer gap-3 rounded-lg border p-3',
              selection.service===option && 'border-yellow-500 bg-yellow-50 dark:bg-yellow-950/40')}>
              <input type="radio" name="batch-service" className="shrink-0 self-start mt-1"
                checked={selection.service===option} onChange={()=>update({service:option})}/>
              <span className="min-w-0 grow">
                <span className="flex flex-wrap justify-between gap-2 font-semibold">
                  <span>{services[option]}</span><span>{money(option==='economy'?0:policy.feeCents)}</span>
                </span>
                <span className="mt-1 block text-xs leading-5 text-muted-foreground">{option==='economy'
                  ?'We keep looking for a match until we find one or you leave Economy. No guaranteed mailing date.'
                  :'Mail within three business days after proof approval and payment. Delivery time is separate.'}</span>
              </span>
            </label>)}
        </fieldset>}
        {quote && !choose && <p className="rounded-lg bg-muted p-3">{quote.exclusions.length>0
          ? quote.exclusions.join(' · ')+' · Individual processing · '+money(quote.feeCents) : quote.reason}</p>}
      </section>
      <div className="min-w-0 space-y-4" aria-live="polite">
        <section aria-label="Checkout preview" className="space-y-3 rounded-xl border bg-card p-5 shadow-sm">
          <h3 className="font-semibold">{choices?'Original checkout':'Checkout preview'}</h3>
          {!quote ? <p role="alert">Enter a whole number from 1 to 1,000,000 pieces.</p> :
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-y py-3">
                <span>Small-order fee</span>
                <strong className="text-xl tabular-nums">{quote.feeCents===null?'Select service':money(quote.feeCents)}</strong>
              </div>
              <p className="font-medium">{services[quote.service]} · {selection.quantity.toLocaleString('en-US')} pieces</p>
              <p>{quote.reason}</p>
              <p>{quote.timing}</p>
              {quote.blockedReason && <p role="alert" className="rounded-md bg-amber-50 p-3 text-amber-950">{quote.blockedReason}</p>}
              {projection?.mailBy && <p>Illustrative mail-by date <strong>{projection.mailBy}</strong></p>}
            </>}
          <p className="text-xs text-muted-foreground">Fictional order. No payment or live guarantee is available. Supplier timing is unverified.</p>
        </section>
        {status && <section aria-label="Customer order status" className="space-y-2 rounded-xl border bg-card p-5 shadow-sm">
          <h3 className="font-semibold">Your order</h3>
          <p>{status.id} · {status.quantity.toLocaleString('en-US')} pieces</p>
          {(!choices || ['waiting','decision','matched'].includes(choices.review.status)) &&
            <p className="font-medium">{statuses[status.status]}</p>}
          {choices && <CustomerEconomy {...choices}/>}
          {status.tracking && <p>Tracking · {status.tracking}</p>}
        </section>}
      </div>
    </div>
  </div>
}

function simulate(selection:BatchSelection,policy:BatchPolicy,scenario:BatchScenario,state:EconomyState) {
  const quote=Number.isInteger(selection.quantity) && selection.quantity>0 && selection.quantity<=1000000
    ? quoteBatch(selection,policy) : null
  if (!quote || quote.feeCents===null || quote.blockedReason) return {quote,plan:null,projection:null,status:null,economy:null}
  const schedule={
    calendar:fictionalBatchCalendar,now:scenario.now,
    proofApprovedAt:'2026-12-24T14:00:00Z',captureConfirmedAt:'2026-12-24T15:00:00Z',
    holdExpiresAt:'2026-12-30T20:00:00Z',
  }
  const projection=quote.service==='guaranteed'||quote.service==='economy'
    ? projectBatchDeadline({...schedule,service:quote.service,economyDays:policy.economyDays}) : null
  const order=demoBatchOrder('SIM-A',selection,policy)
  order.latestReleaseAt=projection?.latestReleaseAt??null
  order.economyReviewAt=projection?.reviewAt??null
  order.economyDecisionAt=projection?.decisionAt??null
  const orders=[order]
  if (scenario.partner!=='none' && !state.waiver && !state.consent && !state.cancellation) {
    const quantity=scenario.partner==='small'?120:500
    const candidate:BatchSelection={
      ...selection,quantity,service:quantity<policy.threshold?'economy':null,
      stock:scenario.partner==='different'?'different stock':selection.stock,
    }
    const companion=demoBatchOrder('SIM-B',candidate,policy)
    if (quoteBatch(candidate,policy).service==='economy') {
      const partner=projectBatchDeadline({...schedule,service:'economy',economyDays:policy.economyDays})
      companion.economyReviewAt=partner.reviewAt
      companion.economyDecisionAt=partner.decisionAt
    }
    orders.push(companion)
  }
  const plan=planBatches(orders,scenario.now,policy)
  const row=plan.rows.find(item=>item.id===order.id)
  const scope={tenant:order.tenant,customer:order.customer}
  // Illustrative standalone costs for the private exercise only. No connection to pricing.
  const input={...schedule,order,policy,matched:row?.status==='scheduled',
    revenueCents:selection.quantity*125,individualCostCents:3500+selection.quantity*90}
  const economy=quote.service==='economy'?{input,review:economyReview(input,state)}:null
  // Later-state examples are projections of separate fictional approvals, never commands.
  if (row?.status==='scheduled' && (!economy || economy.review.status==='matched') && scenario.stage!=='pending') {
    const example={...order,stage:scenario.stage,writtenApproved:true,portalApproved:true}
    const later=planBatches([example],scenario.now,policy).rows[0]
    return {quote,plan,projection,economy,status:later?customerBatchStatus(scope,example,later):null}
  }
  return {quote,plan,projection,economy,status:row?customerBatchStatus(scope,order,row):null}
}

export function BatchingReview() {
  const [policy,setPolicy]=useState(defaultBatchPolicy)
  const [draft,setDraft]=useState(initial)
  const [quantity,setQuantity]=useState(String(initial.quantity))
  const [scenario,setScenario]=useState(initialScenario)
  const [view,setView]=useState<'customer'|'staff'|'planner'>('customer')
  const [decision,setDecision]=useState<EconomyState>(initialEconomy)
  const selection={...draft,quantity:Number(quantity)}
  const preview=useMemo(()=>simulate({...draft,quantity:Number(quantity)},policy,scenario,decision),
    [draft,quantity,policy,scenario,decision])
  const {economy}=preview
  // Record each simulated event once, even when a view remounts or React repeats
  // an effect. A confirmed match takes precedence over a pending reminder.
  useEffect(()=>{
    if (!economy) return
    const {input,review:{matchKey,noticeKey}}=economy
    if (matchKey) setDecision(current=>applyEconomyAction(input,current,{type:'match',key:matchKey}))
    else if (noticeKey) setDecision(current=>applyEconomyAction(input,current,{type:'record',key:noticeKey}))
  },[economy])
  const choices:EconomyProps|null=economy && {...economy,
    act:action=>setDecision(current=>applyEconomyAction(economy.input,current,action))}
  function update(change:Partial<BatchSelection>,amount?:string) {
    setDecision(initialEconomy)
    if (amount!==undefined) setQuantity(amount)
    // A revised order needs a fresh companion. Do not lock it to the previous
    // example's partner before the operator can review the new specifications.
    setScenario({...scenario,partner:change.service ? scenario.partner : 'none',stage:'pending'})
    setDraft({...draft,service:null,...change,...(change.format && (change.format==='letter'?
      {stock:initial.stock,finishing:initial.finishing}:{stock:'100# dull cover',finishing:'4/4'}))})
  }
  return <section aria-label="Batching rehearsal" className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-lg font-semibold">Small orders and batching</h2>
      <div className="flex flex-wrap gap-2">
        {view!=='planner' && choices && <Button type="button" size="sm" variant="outline"
          onClick={()=>{setDecision(initialEconomy);setScenario(initialScenario)}}>Reset example</Button>}
        <Button type="button" size="sm" variant={view==='customer'?'default':'outline'} aria-pressed={view==='customer'}
          onClick={()=>setView('customer')}>Customer preview</Button>
        <Button type="button" size="sm" variant={view==='staff'?'default':'outline'} aria-pressed={view==='staff'}
          onClick={()=>setView('staff')}>Staff planning</Button>
        <Button type="button" size="sm" variant={view==='planner'?'default':'outline'} aria-pressed={view==='planner'}
          onClick={()=>setView('planner')}>Smart Batch Planner</Button>
      </div>
    </div>
    <SmartPlanner active={view==='planner'}/>
    {view==='staff' && <StaffPlanning policy={policy} save={next=>{setPolicy(next);update({})}}
      scenario={scenario} change={setScenario} projection={preview.projection} plan={preview.plan}
      individual={!!choices && !['waiting','decision','matched'].includes(choices.review.status)}
      matched={!!decision.matchedAt}
      economy={choices && <StaffEconomy {...choices}/>}/>}
    {view==='customer' &&
      <CustomerPreview selection={selection} quantity={quantity} update={update} policy={policy} scenario={preview} choices={choices}/>}
  </section>
}
