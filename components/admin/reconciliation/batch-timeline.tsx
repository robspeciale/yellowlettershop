'use client'

import { Check, FileText, LockKeyhole, Pause, ShieldCheck } from 'lucide-react'
import { batchTimelineResponse, type BatchEvent, type BatchTimeline } from '@/lib/reconciliation/batch-timeline'
import { cn } from '@/lib/utils'
import { usePrivateReview } from './use-private-review'

const parse=(raw:unknown)=>batchTimelineResponse().parse(raw).timeline
const date=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'})

function describe(event:BatchEvent):[typeof Check,string,string] {
  switch(event.kind) {
    case 'hold':
      return [Pause,'Reservation put on hold','The restored records were older than the independent checkpoint.']
    case 'evidence':
      return [FileText,'Original records checked',event.reference+' matched the original reservation and all three orders.']
    case 'first-approval':
      return [ShieldCheck,'Reviewer 1 used the first approval','The approval was consumed and cannot be used again.']
    case 'interruption':
      return [Pause,'Confirmation interrupted','The first process stopped before confirmation. A different reviewer was required.']
    case 'fresh-evidence':
      return [FileText,'Fresh evidence checked',event.reference+' verified the same reservation after the interruption.']
    case 'second-approval':
      return [ShieldCheck,'Reviewer 2 used a new approval','The second reviewer approved the fresh evidence.']
    case 'confirmation':
      return [Check,'Original reservation confirmed','The original owner and all three orders stayed the same.']
    case 'second-interruption':
      return [Pause,'Second confirmation interrupted','Both approvals have been used. Staff must investigate before proceeding.']
  }
}

function Milestone({event,showDate}:{event:BatchEvent;showDate:boolean}) {
  const [Icon,title,detail]=describe(event)
  return <li className="relative grid grid-cols-[2rem_minmax(0,1fr)] gap-3 pb-5 last:pb-0">
    <span className={cn('grid size-8 place-items-center rounded-full',Icon===Pause
      ? 'bg-amber-100 text-amber-900' : Icon===Check ? 'bg-emerald-100 text-emerald-900' : 'bg-muted text-foreground')}>
      <Icon className="size-4" aria-hidden/>
    </span>
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 pt-1">
        <h3 className="font-semibold">{title}</h3>
        <time className="text-xs tabular-nums text-muted-foreground" dateTime={event.at}>
          {showDate && date.format(new Date(event.at))+' · '}{event.at.slice(11,19)}
        </time>
      </div>
      <p className="mt-1 leading-5 text-muted-foreground">{detail}</p>
    </div>
  </li>
}

function History({data}:{data:BatchTimeline}) {
  const complete=data.events.at(-1)?.kind==='confirmation'
  return <section aria-labelledby="batch-title" data-batch-history="" className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(17rem,31%)_minmax(0,1fr)]">
    <div className="min-w-0 rounded-xl border bg-card p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold" id="batch-title">Batch reservation</h2>
        <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
          <LockKeyhole className="size-3.5" aria-hidden/>Read only
        </span>
      </div>
      <p className="mt-4 text-3xl font-semibold tracking-tight tabular-nums">{data.pieces.toLocaleString('en-US')} pieces</p>
      <p className="mt-1 font-mono text-xs text-muted-foreground">{data.batch}</p>
      <dl className="mt-5 space-y-3 border-y py-4">
        <div className="flex justify-between gap-2"><dt>Orders</dt><dd className="font-medium">{data.orders}</dd></div>
        <div className="flex justify-between gap-2"><dt>Reservations</dt><dd className="font-medium">{data.reservations}</dd></div>
      </dl>
      <p className="mt-4 leading-5 text-muted-foreground">{complete
        ? 'The original reservation was kept. No duplicate was created. Nothing was released for printing.'
        : 'The reservation remains on hold. Do not reserve these orders again.'}</p>
    </div>
    <div className="min-w-0 rounded-xl border bg-card shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b p-5">
        <div>
          <h2 id="batch-timeline-title" className="text-base font-semibold">Batch recovery timeline</h2>
          <p className="mt-1 text-xs text-muted-foreground">Fictional events · Times in UTC</p>
        </div>
        <span className={cn('rounded-full px-2.5 py-1 text-xs font-semibold',complete
          ? 'bg-emerald-100 text-emerald-950' : 'bg-amber-100 text-amber-950')}>{complete?'Review complete':'On hold'}</span>
      </div>
      <ol className="p-4 sm:p-5" aria-labelledby="batch-timeline-title">
        {data.events.map((event,i)=><Milestone key={event.kind} event={event}
          showDate={!i || event.at.slice(0,10)!==data.events[i-1].at.slice(0,10)}/>)}
      </ol>
    </div>
  </section>
}

export function BatchRecovery() {
  const state=usePrivateReview('/api/admin/reconciliation/batch-recovery',parse)
  if(state.kind==='ready' && state.data) return <History data={state.data}/>
  const error=state.kind==='denied' || state.kind==='unavailable'
  return <section className="rounded-xl border bg-card p-6" role={error?'alert':'status'}>
    {state.kind==='loading' ? 'Loading batch history…' :
      state.kind==='denied' ? 'This account cannot view batch history.' :
      state.kind==='unavailable' ? 'Batch history could not be verified. Reload to try again.' :
      'No batch recovery history is available.'}
  </section>
}
