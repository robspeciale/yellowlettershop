'use client'

import { useState } from 'react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { money } from '@/lib/reconciliation/contract'
import { changeBatchPolicy, defaultBatchPolicy, type BatchPolicy } from '@/lib/orders/batch-policy'
import { batchMetrics, type planBatches } from '@/lib/orders/batch-planner'
import type { projectBatchDeadline } from '@/lib/orders/batch-deadline'

export type BatchScenario={
  partner:'small'|'large'|'different'|'none'
  now:string
  stage:'pending'|'printing'|'mailed'
}
export const initialScenario:BatchScenario={partner:'none',now:'2026-12-24T16:00:00Z',stage:'pending'}
const numeric = {
  threshold:'Small-order threshold',feeCents:'Small-order fee in dollars',
  standardTarget:'Standard target',firstClassTarget:'First-Class target',
  economyDays:'First Economy check-in on business day',
}
const switches = {
  batchStandard:'Standard mail',batchFirstClass:'First-Class mail',
  allowStamped:'Regular stamps',allowSharedTracking:'Order-specific tracking within a batch',
}

function Settings({policy,save}:{policy:BatchPolicy;save:(next:BatchPolicy)=>void}) {
  const [message,setMessage]=useState('')
  const [version,reset]=useState(0)
  function update(input:unknown) {
    // Only an in-memory policy for this local, staff-gated rehearsal.
    const changed=changeBatchPolicy({role:'admin',verified:true},input)
    if (!changed) {
      setMessage('Check the whole-piece limits, enter 1–30 business days and a fee from $0 to $10,000 with up to two decimals.')
      return
    }
    save(changed)
    reset(n=>n+1)
    setMessage('Simulation updated. Check the new fee and choose a service again if needed.')
  }
  return <section aria-label="Simulation settings" className="min-w-0 rounded-xl border bg-card p-5 shadow-sm">
    <h3 className="font-semibold">Batching rules</h3>
    <p className="mt-1 text-xs text-muted-foreground">Administrator simulation only. Changes expire when this view closes.</p>
    <form key={version} className="mt-4 space-y-4" noValidate onChange={()=>setMessage('')} onSubmit={e=>{
      e.preventDefault()
      const form=new window.FormData(e.currentTarget)
      const integer=(key:string)=>/^\d+$/.test(String(form.get(key)))?Number(form.get(key)):NaN
      const amount=String(form.get('feeCents'))
      const feeCents=/^\d+(?:\.\d{1,2})?$/.test(amount)?Math.round(Number(amount)*100):NaN
      update({
        threshold:integer('threshold'),feeCents,standardTarget:integer('standardTarget'),
        firstClassTarget:integer('firstClassTarget'),economyDays:integer('economyDays'),
        ...Object.fromEntries(Object.keys(switches).map(key=>[key,form.has(key)])),
      })
    }}>
      <div className="grid gap-3 sm:grid-cols-2">
        {(Object.keys(numeric) as (keyof typeof numeric)[]).map(key=>
          <label key={key} className="space-y-1.5 font-medium">{numeric[key]}
            <Input name={key} inputMode={key==='feeCents'?'decimal':'numeric'}
              defaultValue={key==='feeCents'?(policy[key]/100).toFixed(2):policy[key]}/>
          </label>)}
      </div>
      <fieldset className="space-y-2">
        <legend className="font-medium">Allow batching for</legend>
        {(Object.keys(switches) as (keyof typeof switches)[]).map(key=>
          <label key={key} className="flex items-center gap-2">
            <input type="checkbox" name={key} defaultChecked={policy[key]}/>{switches[key]}
          </label>)}
      </fieldset>
      <p className="text-xs leading-5 text-muted-foreground">Forever stamps and isolated tracking always require separate processing. Postal targets need verified eligibility.</p>
      <div className="flex flex-wrap gap-2">
        <Button type="submit">Apply to simulation</Button>
        <Button type="button" variant="outline" onClick={()=>update(defaultBatchPolicy)}>Reset rules</Button>
      </div>
      {message && <p role="status">{message}</p>}
    </form>
  </section>
}

const selectStyle='block h-10 w-full rounded-md border bg-background px-2 text-base font-normal focus-visible:ring-2 focus-visible:ring-ring sm:text-sm'
type Plan=ReturnType<typeof planBatches>
type Projection=ReturnType<typeof projectBatchDeadline>
type Props={
  policy:BatchPolicy
  save:(next:BatchPolicy)=>void
  plan:Plan|null
  scenario:BatchScenario
  change:(next:BatchScenario)=>void
  projection:Projection|null
  economy?:React.ReactNode
  individual?:boolean
  matched?:boolean
}

function ExampleResults() {
  // Separate completed fictional sample. The open plan has no actual supplier costs.
  const outcome=batchMetrics([{ids:['SIM-X','SIM-Y']},{ids:['SIM-Z']}],[
    {ids:['SIM-X','SIM-Y'],revenueCents:26000,standaloneCents:25200,actualCents:21200},
    {ids:['SIM-Z'],revenueCents:7200,standaloneCents:8100,actualCents:8100},
  ])
  return <section aria-label="Completed examples" className="space-y-3 rounded-xl border bg-card p-5 shadow-sm">
    <h3 className="font-semibold">Completed orders · separate fictional sample</h3>
    <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {[
        ['Batched orders',outcome.batchedOrders+' of '+outcome.orders],
        ['Batch savings',money(outcome.savingsCents)],
        ['Unbatched costs',money(outcome.unbatchedCents)],
        ['Margin',money(outcome.marginCents)],
      ].map(([title,value])=><div key={title}><dt className="text-xs text-muted-foreground">{title}</dt>
        <dd className="mt-1 text-lg font-semibold tabular-nums">{value}</dd></div>)}
    </dl>
    {outcome.alerts.map(alert=><p key={alert} className="rounded-md bg-amber-50 p-3 text-amber-950">{alert}</p>)}
  </section>
}

export function StaffPlanning({policy,save,plan,scenario,change,projection,economy,individual,matched}:Props) {
  const group=individual?null:plan?.groups.find(item=>item.ids.includes('SIM-A'))
  const row=individual?null:plan?.rows.find(item=>item.id==='SIM-A')
  const warning=projection?.reviewAt ? null : projection?.alert
  const alerts=(plan?.alerts??[]).filter(text=>(!warning && !economy) || !text.startsWith('SIM-A · '))
  const deadline=projection?.latestReleaseAt && new Date(projection.latestReleaseAt).toLocaleString('en-US',{
    timeZone:projection.timeZone,month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short',
  })
  return <div className="space-y-4">
    <div className="grid min-w-0 items-start gap-4 lg:grid-cols-2">
      <section aria-label="Staff scenario" className="min-w-0 space-y-4 rounded-xl border bg-card p-5 shadow-sm">
        <h3 className="font-semibold">Plan the sample mailing</h3>
        <p className="leading-5 text-muted-foreground">YLS groups compatible orders before submission.
          Redstone co-mingling affects Standard postage only. Below 250 postcards, the $50 supplier print minimum
          is separate from the customer fee. The letter minimum still needs confirmation.</p>
        <label className="block space-y-1.5 font-medium">Companion order
          <select className={selectStyle} value={scenario.partner} disabled={matched} onChange={e=>change({...scenario,
            partner:e.target.value as BatchScenario['partner'],stage:'pending'})}>
            <option value="none">No match</option>
            <option value="small">120 pieces · same specifications</option>
            <option value="large">500 pieces · same specifications</option>
            <option value="different">500 pieces · different stock</option>
          </select>
        </label>
        {matched && <p>Match recorded. Use Reset example to try a different companion.</p>}
        <label className="block space-y-1.5 font-medium">Review time
          <select className={selectStyle} value={scenario.now} onChange={e=>change({...scenario,now:e.target.value,stage:'pending'})}>
            <option value={initialScenario.now}>Dec 24, 2026 · 11 AM Eastern</option>
            <option value="2026-12-28T18:30:00Z">Dec 28, 2026 · 1:30 PM Eastern</option>
            <option value="2026-12-28T19:01:00Z">Dec 28, 2026 · 2:01 PM Eastern</option>
            <option value="2026-12-30T16:00:00Z">Dec 30, 2026 · 11 AM Eastern</option>
            <option value="2026-12-31T20:00:00Z">Dec 31, 2026 · 3 PM Eastern</option>
            <option value="2027-01-04T16:00:00Z">Jan 4, 2027 · 11 AM Eastern</option>
            <option value="2027-01-05T16:00:00Z">Jan 5, 2027 · 11 AM Eastern</option>
            <option value="2027-01-07T20:00:00Z">Jan 7, 2027 · 3 PM Eastern</option>
            <option value="2027-01-12T16:00:00Z">Jan 12, 2027 · 11 AM Eastern</option>
            <option value="2027-01-13T16:00:00Z">Jan 13, 2027 · 11 AM Eastern</option>
            <option value="2027-01-19T16:00:00Z">Jan 19, 2027 · 11 AM Eastern</option>
            <option value="2027-02-02T16:00:00Z">Feb 2, 2027 · 11 AM Eastern</option>
            <option value="2027-02-08T16:00:00Z">Feb 8, 2027 · 11 AM Eastern</option>
            <option value="2027-02-15T16:00:00Z">Feb 15, 2027 · 11 AM Eastern</option>
          </select>
        </label>
        {!individual && <div className="space-y-2 rounded-lg bg-muted/50 p-4" aria-live="polite">
          {!row && !individual && <p>Complete the mailing options in Customer preview to see a plan.</p>}
          {row && <p><strong>{row.id} · {row.status}</strong> · {row.reason}</p>}
          {group && <>
            <p>{group.quantity.toLocaleString('en-US')} pieces · {group.ids.length} {group.ids.length===1?'order':'orders'}</p>
            <p>Print threshold {group.printThresholdMet?'met':'unmet'}{group.letterThresholdProvisional?' (provisional for letters)':''}.
              Postal target {group.postalTargetMet?'met':'unmet'}. Eligibility still needs confirmation.</p>
            {group.commingleCandidate && <p>Review Standard co-mingling separately with Redstone.</p>}
          </>}
          {deadline && <p>Latest safe release · {deadline}<br/>Mail by {projection?.mailBy}</p>}
          {projection?.reviewOn && projection.economyPhase!=='decision' && row?.status==='waiting' &&
            <p>Economy staff review · {projection.reviewOn}. Mailing date still pending.</p>}
          {[warning,...alerts].filter(Boolean).map(alert=>
            <p className="rounded-md bg-amber-50 p-3 text-amber-950" key={alert}>{alert}</p>)}
        </div>}
        {economy}
        <label className="block space-y-1.5 font-medium">Order status example
          <select className={selectStyle} value={scenario.stage} disabled={row?.status!=='scheduled'}
            onChange={e=>change({...scenario,stage:e.target.value as BatchScenario['stage']})}>
            <option value="pending">Current plan</option>
            <option value="printing">Printing after manual approvals</option>
            <option value="mailed">Mailed after manual approvals</option>
          </select>
        </label>
        <p className="text-xs leading-5 text-muted-foreground">See the status in Customer preview. This exercise assumes proof approval and confirmed payment on December 24.
          Separate manual approvals are required before printing. No live release is available.</p>
      </section>
      <Settings policy={policy} save={save}/>
    </div>
    <ExampleResults/>
  </div>
}
