'use client'

import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { onReviewEnd } from '@/lib/reconciliation/access-signal'
import { money } from '@/lib/reconciliation/contract'
import {
  sharedAction, sharedReceipt, sharedState, type SharedAction, type SharedState,
} from '@/lib/orders/shared-batch-contract'

const views=['Available orders','My reservations','All reservations','Needs review','Reservation history'] as const
type View=typeof views[number]
type Booking=SharedState['reservations'][number]
type Submit=(request:SharedAction)=>void
type Status='loading'|'ready'|'denied'|'unavailable'
type Notice={message:string;error:boolean}
const local:RequestInit={cache:'no-store',mode:'same-origin',credentials:'same-origin',redirect:'error'}
const denied=(response:Response)=>[401,403,404].includes(response.status)
const privateRead=(response:Response)=>response.headers.get('cache-control')==='private, no-store'
const count=(quantity:number)=>quantity.toLocaleString('en-US')

function useRegister() {
  const [status,setStatus]=useState<Status>('loading')
  const [data,show]=useState<SharedState>()
  const [notice,report]=useState<Notice>()
  const [pending,retain]=useState<SharedAction>()
  const [busy,setBusy]=useState(false)
  const [sequence,resetForms]=useState(0)
  const commands=useRef<{refresh:()=>void;submit:Submit;recover:()=>void}|undefined>(undefined)

  useEffect(()=>{
    let ended=false,writing=false
    let identity:string|undefined
    let uncertain:SharedAction|undefined
    let active:AbortController|undefined
    let next:ReturnType<typeof setTimeout>|undefined

    function cancel() {
      clearTimeout(next)
      active?.abort()
      active=undefined
    }
    function clear(kind:Status) {
      cancel()
      writing=false
      if (kind==='denied') {
        ended=true
        uncertain=undefined
      }
      flushSync(()=>{
        show(undefined)
        retain(undefined)
        report(undefined)
        setBusy(false)
        setStatus(kind)
      })
    }
    const logout=()=>clear('denied')
    async function refresh() {
      if (ended || writing || document.hidden) return
      cancel()
      const reader=new AbortController()
      active=reader
      const expiry=setTimeout(()=>{if (reader===active) clear('unavailable')},5000)
      try {
        const response=await fetch('/exercise/state',{...local,signal:reader.signal})
        if (reader!==active) return
        if (denied(response)) return logout()
        if (!response.ok || !privateRead(response)) return clear('unavailable')
        const state=sharedState.parse(await response.json())
        if (reader!==active) return
        if (identity && identity!==state.staff) return logout()
        identity=state.staff
        show(state)
        retain(uncertain)
        if (uncertain) report({error:true,message:'Confirmation is missing. Check the original request before taking another action.'})
        setStatus('ready')
        setBusy(false)
        next=setTimeout(()=>void refresh(),2000)
      } catch {
        if (reader===active) clear('unavailable')
      } finally {
        clearTimeout(expiry)
      }
    }
    // Never repeat a mutation after a lost reply. The server must perform an
    // exact lookup using the same operation, original reason and reviewed IDs.
    async function send(request:SharedAction,lookup=false) {
      if (ended || document.hidden || writing || !!uncertain!==lookup) return
      cancel()
      writing=true
      uncertain=request
      setBusy(true)
      report(undefined)
      const writer=new AbortController()
      active=writer
      const expiry=setTimeout(()=>writer.abort(),5000)
      try {
        const response=await fetch('/exercise/action',{
          ...local,method:'POST',signal:writer.signal,body:JSON.stringify(request),
          headers:{'content-type':'application/json',...(lookup && {'x-recover-only':'1'})},
        })
        if (writer!==active) return
        if (denied(response)) return logout()
        if (!privateRead(response)) throw Error('Unverified response')
        if (response.ok) {
          const receipt=sharedReceipt.parse(await response.json())
          if (writer!==active) return
          report({error:false,message:receipt.message})
          resetForms(value=>value+1)
        } else if (!lookup && [400,409,422].includes(response.status)) {
          report({error:true,message:'The selection could not be saved. Review the updated orders before choosing again.'})
        } else throw Error('Unconfirmed decision')
        uncertain=undefined
        retain(undefined)
      } catch {
        if (writer!==active) return
        retain(request)
      } finally {
        clearTimeout(expiry)
        if (writer===active) {
          writing=false
          void refresh()
        }
      }
    }
    commands.current={
      refresh,submit:request=>void send(sharedAction.parse(request)),
      recover:()=>{if (uncertain) void send(uncertain,true)},
    }
    const hide=()=>{if (!ended) clear('loading')}
    const visible=()=>document.hidden?hide():void refresh()
    const restore=(event:PageTransitionEvent)=>{if (event.persisted) visible()}
    const unsubscribe=onReviewEnd(logout)
    document.addEventListener('visibilitychange',visible)
    window.addEventListener('pagehide',hide)
    window.addEventListener('pageshow',restore)
    window.addEventListener('focus',refresh)
    void refresh()
    return ()=>{
      ended=true
      cancel()
      commands.current=undefined
      unsubscribe()
      document.removeEventListener('visibilitychange',visible)
      window.removeEventListener('pagehide',hide)
      window.removeEventListener('pageshow',restore)
      window.removeEventListener('focus',refresh)
    }
  },[])
  return {status,data,notice,pending,busy,sequence,commands}
}

function Reason({label,value,change}:{label:string;value:string;change:(text:string)=>void}) {
  return <label className="block space-y-1.5 font-medium">{label}
    <Input required autoComplete="off" maxLength={300} placeholder="Use fictional details only"
      value={value} onChange={event=>change(event.target.value)}/>
  </label>
}

function Available({plans,submit}:{plans:SharedState['plans'];submit:Submit}) {
  const [chosen,select]=useState(plans[0]?.id)
  const [reason,edit]=useState('')
  const current=plans.find(plan=>plan.id===chosen)
  if (!plans.length) return <p>No eligible orders are available for a new reservation.</p>
  return <div className="grid min-w-0 gap-5 lg:grid-cols-2">
    <section aria-label="Reviewed runs" className="min-w-0 space-y-3">
      <label className="block space-y-1.5 font-medium">Plan to review
        <select value={current?.id ?? ''} className="block h-10 w-full rounded-md border bg-background px-2 text-base font-normal focus-visible:ring-2 focus-visible:ring-ring sm:text-sm"
          onChange={event=>{select(event.target.value);edit('')}}>
          {!current && <option value="" disabled>Choose an available plan</option>}
          {plans.map(plan=><option key={plan.id} value={plan.id}>{plan.label}</option>)}
        </select>
      </label>
      {current ? <>
        <ol className="divide-y">{current.runs.map((run,i)=><li key={i} className="space-y-1 py-2">
          <div className="flex flex-wrap justify-between gap-2 font-semibold">
            <span>Run {i+1}</span><span>{count(run.pieces)} pieces</span>
          </div>
          <p className="text-muted-foreground">{run.orders.join(' · ')}</p>
        </li>)}</ol>
        <p>Estimated contribution · <strong>{current.contributionCents<0?'-':''}{money(Math.abs(current.contributionCents))}</strong></p>
      </> : <p role="alert">The plan changed. Choose a current plan to review.</p>}
    </section>
    {current && <section aria-label="Reserve selection" className="min-w-0 space-y-3 rounded-lg border p-4">
      <h3 className="font-semibold">{count(current.runs.reduce((n,run)=>n+run.orders.length,0))} orders · {count(current.runs.reduce((n,run)=>n+run.pieces,0))} pieces</h3>
      <p>Reserve all runs together. If another reviewer claims any order, the entire selection stops.</p>
      <Reason label="Decision reason" value={reason} change={edit}/>
      <Button type="button" variant="brand" disabled={!reason.trim()} onClick={()=>submit({
        action:'reserve',planId:current.id,reason,operationId:window.crypto.randomUUID(),
      })}>Reserve plan</Button>
    </section>}
  </div>
}

function Reservation({row,submit,held}:{row:Booking;submit:Submit;held:boolean}) {
  const [action,choose]=useState<'transfer'|'dissolve'>()
  const [reason,edit]=useState('')
  return <li className="min-w-0 space-y-2 py-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-semibold">{row.owner} · {count(row.pieces)} pieces</h3>
      <strong className="rounded-md bg-muted px-2 py-1 text-xs">
        {row.state==='held'?'On hold':row.state==='dissolved'?'Dissolved':'Reserved'}{row.overdue?' · Overdue':''}
      </strong>
    </div>
    <p>{row.orders.join(' · ')}</p>
    <p className="text-xs text-muted-foreground">Reservation {row.id} · Version {row.version}</p>
    {!held && row.state==='reserved' && (action ? <div className="max-w-lg space-y-3 rounded-lg border p-3">
      <p>{action==='transfer'?'Transfer this reservation to the other fictional reviewer. All orders stay assigned.':
        'Dissolve this reservation only if there is no production commitment. Orders need a fresh review.'}</p>
      <Reason label="Reason for change" value={reason} change={edit}/>
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={!reason.trim()} variant={action==='dissolve'?'destructive':'brand'}
          onClick={()=>submit({action,reservationId:row.id,version:row.version,reason,operationId:window.crypto.randomUUID()})}>
          {action==='transfer'?'Confirm transfer':'Confirm dissolution'}
        </Button>
        <Button type="button" variant="outline" onClick={()=>{choose(undefined);edit('')}}>Cancel</Button>
      </div>
    </div> : <div className="flex flex-wrap gap-2">
      <Button type="button" variant="outline" size="sm" onClick={()=>choose('transfer')}>Transfer</Button>
      <Button type="button" variant="outline" size="sm" onClick={()=>choose('dissolve')}>Dissolve</Button>
    </div>)}
  </li>
}

function Register() {
  const {status,data,notice,pending,busy,sequence,commands}=useRegister()
  const [view,choose]=useState<View>('Available orders')
  const refresh=()=>commands.current?.refresh()
  if (status==='denied') return <p role="alert">Staff access ended. Sign in before reviewing reservations.</p>
  if (status==='unavailable') return <div role="alert" className="space-y-2">
    <p>Reservations could not be verified. Check the history before making another decision.</p>
    <Button type="button" variant="outline" onClick={refresh}>Reload</Button>
  </div>
  if (!data) return <p role="status">Checking staff access and available orders…</p>
  const {staff,plans,reservations,events,held}=data
  const blocked=busy || !!pending || held
  const submit:Submit=request=>{if (!blocked) commands.current?.submit(request)}
  const review=reservations.filter(row=>row.state==='held' || row.overdue)
  const rows=view==='My reservations'?reservations.filter(row=>row.mine):view==='Needs review'?review:reservations
  return <section aria-label="Smart Batch Planner" className="min-w-0 space-y-4 rounded-xl border bg-card p-4 text-sm shadow-sm [overflow-wrap:anywhere] sm:p-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="space-y-1">
        <p className="text-xs font-medium text-muted-foreground">Smart Batch Planner · {staff}</p>
        <h2 className="text-xl font-semibold">Shared reservations</h2>
        <p>Local simulation with fictional orders. No payments or printer submissions.</p>
      </div>
      <Button type="button" variant="outline" onClick={refresh} disabled={busy}>Refresh</Button>
    </div>
    <div role="group" aria-label="Reservation views" className="flex flex-wrap gap-2">
      {views.map(label=><Button key={label} type="button" size="sm" variant={view===label?'brand':'outline'}
        aria-pressed={view===label} onClick={()=>choose(label)}>{label}</Button>)}
    </div>
    {held && <p role="alert" className="rounded-lg bg-amber-50 p-3 text-amber-950">Reservations are on hold. Staff must verify the original records before any changes.</p>}
    {review.length>0 && <p className="font-semibold">Needs review · {review.length}</p>}
    {busy && <p role="status">Checking the decision…</p>}
    {notice && <p role={notice.error?'alert':'status'}>{notice.message}</p>}
    {pending && <Button type="button" variant="outline" disabled={busy} onClick={()=>commands.current?.recover()}>Check original request</Button>}
    <fieldset key={sequence} disabled={blocked} className="min-w-0 border-t pt-4">
      <legend className="sr-only">{view}</legend>
      {view==='Reservation history' ? events.length
        ? <ol className="divide-y">{events.map((item,i)=><li key={i} className="space-y-1 py-3">
            <p className="font-semibold">{item.action} · {item.staff}</p>
            <p>{item.reference}</p>
            <time className="text-xs text-muted-foreground" dateTime={item.at}>{new Date(item.at).toUTCString()}</time>
          </li>)}</ol>
        : <p>No reservation events yet.</p>
        : view==='Available orders'?<Available plans={plans} submit={submit}/>
        : rows.length?<ul className="divide-y">{rows.map(row=><Reservation key={row.id+'-'+row.version} row={row} held={held} submit={submit}/>)}</ul>
        : <p>{view==='Needs review'?'No reservations need review.':'No reservations in this view.'}</p>}
    </fieldset>
  </section>
}

export function SharedReservations() {
  return process.env.NODE_ENV==='production'?null:<Register/>
}
