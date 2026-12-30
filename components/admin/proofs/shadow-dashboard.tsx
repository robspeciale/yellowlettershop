'use client'

import { useEffect, useState } from 'react'
import { AlertTriangle, CirclePause, FileSearch, RefreshCw, Settings2, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { incidentReminder,recommendation,type Case,type ShadowView } from '@/lib/fulfillment/shadow-contract'
import { useShadowReview,type Submit } from './use-shadow-review'
import { Grade,inQueue,overdue,ShadowQueue,type Queue } from './shadow-queue'
import { ProofViewer } from './proof-viewer'
import { Findings,History,ReviewActions } from './review-panel'
import { ReviewSettings } from './review-settings'
import { PilotValidationPanel } from './pilot-validation-panel'

function Review({item,state,busy,submit}:{item:Case;state:ShadowView;busy:boolean;submit:Submit}) {
  const [view,setView]=useState<number|null>(null)
  const [focus,setFocus]=useState<number|null>(null)
  const [available,setAvailable]=useState(false)
  const index=view??item.revisions.length-1
  const revision=item.revisions[index]
  const current=index===item.revisions.length-1
  const rec=current?recommendation(item,state):'Read-only history'
  return <article className="min-w-0 space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <div className="mb-1 flex flex-wrap items-center gap-2 text-sm">
          <h2 className="text-lg font-semibold tracking-tight">{item.id} · {item.label}</h2>
          <Grade grade={revision?.comparison.grade}/><span className="font-medium">{rec}</span>
        </div>
        <p className="text-xs text-muted-foreground">Spring Seed Swap · 4 x 6 postcard · 100# dull cover 4/1 · {item.jobId}</p>
      </div>
      {item.revisions.length>0 && <select aria-label="Proof revision" className="h-9 rounded-md border bg-background px-2 text-sm"
        value={index} onChange={e=>{setView(Number(e.target.value));setFocus(null)}}>
        {item.revisions.map((_,i)=><option key={i} value={i}>Revision {i+1}{i===item.revisions.length-1?' · latest':''}</option>)}
      </select>}
    </div>
    {item.incidentAt && <p role="status" className="rounded-md bg-amber-100 px-4 py-3 text-sm text-amber-950">
      Urgent · Rob Speciale · {incidentReminder(item,Date.now())}. Printing stays on hold.
    </p>}
    {revision ? <ProofViewer key={item.id+'-'+index} original={state.images.original} expected={state.images.expected}
      onAvailabilityChange={setAvailable}
      received={state.images[revision.variant]} issues={revision.comparison.issues}
      initialPage={revision.comparison.issues[0]?.page??1} focusIndex={focus} onFocusIssue={setFocus} /> :
      <div className="rounded-lg border bg-card p-5 text-sm">
        <FileSearch className="mb-3 size-6 text-muted-foreground" aria-hidden/>
        <p className="font-semibold">{rec}</p>
        <p className="mt-1 text-muted-foreground">{item.eligibility==='unmatched'?'The order and revision have no verified link. Keep this delivery separate.':
          'The fixture has no comparable supplier proof yet. No live files will be fetched.'}</p>
      </div>}
    {current && state.rules.previewEmail && inQueue(item,'Action needed',state,Date.now()) &&
      <div className="rounded-md border bg-card px-4 py-3 text-sm">
        <b>Alert preview · unsent</b><p>Rob, please review {item.id}. {rec}. Keep production on hold.</p>
      </div>}
    <div className="grid min-w-0 items-start gap-4 xl:grid-cols-2">
      {revision && <Findings revision={revision} focus={focus} onFocus={setFocus}/>}
      {current && <ReviewActions item={item} available={available} state={state} submit={submit} busy={busy}/>}
    </div>
    <History state={state} item={item}/>
  </article>
}

export function ShadowDashboard() {
  const {state,busy,locked,error,notice,reload,submit}=useShadowReview()
  const [selected,choose]=useState('')
  const [queue,filter]=useState<Queue>('All proofs')
  const [search,find]=useState('')
  const [settings,toggle]=useState(false)
  const [now,tick]=useState(Date.now)
  useEffect(()=>{const id=setInterval(()=>tick(Date.now()),30000);return ()=>clearInterval(id)},[])
  const items=state?.cases.filter(row=>inQueue(row,queue,state,now)&&
    (row.id+' '+row.label+' '+row.jobId).toLowerCase().includes(search.toLowerCase().trim()))??[]
  const item=items.find(row=>row.id===selected)??items[0]
  const late=state?.cases.filter(row=>overdue(row,now)).length??0
  const failures=state?.cases.filter(row=>['failed','uncertain'].includes(row.status)).length??0
  const pending=state?.cases.filter(row=>['edited','correction'].includes(row.status)).length??0
  return <div className="mx-auto max-w-[1560px] space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Proof review</h1>
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-950">
            <ShieldCheck className="size-4" aria-hidden/>Shadow mode</span>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">Fictional orders only. Printing, email and automatic approvals are off.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={reload} disabled={busy}><RefreshCw/>Reload</Button>
        <Button variant="outline" size="sm" aria-expanded={settings} onClick={()=>toggle(!settings)} disabled={!state}>
          <Settings2/>Review rules</Button>
        {state && !state.paused && <Button size="sm" variant="outline" disabled={busy||locked}
          onClick={()=>submit({type:'pause',reason:'Emergency stop from the shadow dashboard'})}><CirclePause/>Pause</Button>}
      </div>
    </div>
    {error && <div role="alert" className="rounded-lg border border-destructive bg-card p-4 text-sm">{error}</div>}
    {busy && !state && <p role="status" className="p-4 text-sm">Loading local proofs…</p>}
    {state && <>
      {state.paused && <div role="alert" className="rounded-md bg-amber-100 px-4 py-3 text-sm text-amber-950">
        Recommendations are paused for every job. A super admin can resume them in Review rules.
      </div>}
      {settings && <ReviewSettings key={state.version} state={state} busy={busy||locked} submit={submit}/>}
      <PilotValidationPanel state={state} submit={submit} busy={busy||locked}/>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-y py-2 text-xs font-medium">
        <span className="inline-flex items-center gap-1.5 text-muted-foreground"><AlertTriangle className="size-4" aria-hidden/>Needs attention</span>
        <button className="py-1 hover:underline" onClick={()=>{filter('Corrections');find('')}}>{pending} corrections</button>
        {state.rules.showReminders && <button className="py-1 hover:underline" onClick={()=>{filter('Overdue');find('')}}>{late} overdue</button>}
        <button className="py-1 hover:underline" onClick={()=>{filter('Failures');find('')}}>{failures} comparison or receipt failures</button>
        <button className="py-1 font-semibold text-red-700 hover:underline dark:text-red-300" onClick={()=>{filter('Urgent');find('')}}>
          {state.cases.filter(row=>row.incidentAt).length} urgent</button>
        <span role="status" className="ml-auto text-muted-foreground">{busy?'Saving or refreshing…':notice||'Local history · '+state.events.length+' actions'}</span>
      </div>
      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[225px_minmax(0,1fr)] xl:grid-cols-[244px_minmax(0,1fr)]">
        <ShadowQueue state={state} items={items} selected={item?.id} queue={queue} search={search} now={now}
          choose={choose} filter={filter} find={find}/>
        {item?<Review key={item.id+'-'+state.version} item={item} state={state} busy={busy||locked} submit={submit}/>:
          <div className="rounded-lg border bg-card p-5 text-sm">
            <p className="mb-3">No proof matches this view. Change the search or queue.</p>
            <Button variant="outline" size="sm" onClick={()=>{filter('All proofs');find('')}}>Show all proofs</Button>
          </div>}
      </div>
    </>}
  </div>
}
