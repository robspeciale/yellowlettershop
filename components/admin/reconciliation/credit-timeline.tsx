'use client'

import { usePrivateReview } from './use-private-review'
import { Check, FileText, LockKeyhole, Pause, ShieldCheck } from 'lucide-react'
import { money } from '@/lib/reconciliation/contract'
import { redstoneTimelineResponse, timelineResponse, type CreditEvent, type CreditTimeline, type RedstoneTimeline } from '@/lib/reconciliation/credit-timeline'
import { cn } from '@/lib/utils'

const parseTimeline = (raw:unknown)=>timelineResponse.parse(raw).timeline
const parseRedstone = (raw:unknown)=>redstoneTimelineResponse.parse(raw).timeline

function describe(event:CreditEvent) {
  switch (event.kind) {
    case 'evidence':
      return {icon:FileText,title:'Original supplier evidence',detail:event.reference+' documents the original credit.'}
    case 'first-approval':
      return {icon:ShieldCheck,title:'Reviewer 1 approved',detail:'The first approval was used and cannot be reused.'}
    case 'interruption':
      return {icon:Pause,title:'Confirmation interrupted',detail:'The supervisor verified the stop. A different reviewer and fresh evidence were required.'}
    case 'fresh-evidence':
      return {icon:FileText,title:'Updated evidence received',detail:event.reference+' supersedes '+event.supersedes+'.'}
    case 'second-approval':
      return {icon:ShieldCheck,title:'Reviewer 2 approved',detail:'An independent reviewer approved the updated evidence.'}
    case 'confirmation':
      return {icon:Check,title:'Existing credit confirmed',detail:'The review closed without posting another credit.'}
  }
}

function Timeline({data}:{data:CreditTimeline|RedstoneTimeline}) {
  const redstone='invoice' in data
  const last = data.events[data.events.length-1].kind
  const complete = last==='confirmation'
  const status = complete ? 'Review complete' : last==='interruption' || last==='fresh-evidence'
    ? 'Independent review required' : 'Confirmation pending'
  const day = (at:string)=>new Date(at).toLocaleDateString('en-US',{
    month:'short',day:'numeric',year:'numeric',timeZone:'UTC',
  })
  return <section aria-labelledby="credit-title" data-credit-supplier={redstone?'redstone':'accuzip'} className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(17rem,31%)_minmax(0,1fr)]">
    <div className="min-w-0 rounded-xl border bg-card p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold" id="credit-title">{redstone?'Redstone credit':'Supplier credit'}</h2>
        <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
          <LockKeyhole className="size-3.5" aria-hidden/>Read only
        </span>
      </div>
      <p className="mt-4 text-3xl font-semibold tracking-tight tabular-nums">{money(data.creditCents)}</p>
      <p className="mt-1 font-mono text-xs text-muted-foreground">{data.credit}</p>
      <dl className="mt-5 space-y-3 border-y py-4">
        {[
          ...(redstone?[['Invoice',data.invoice]]:[]),
          ['Receipt',data.receipt],['Credit postings',data.postings],['Customer adjustment',money(data.customerDeltaCents)],
        ].map(([label,value])=><div key={label} className="flex flex-wrap justify-between gap-2">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="font-medium tabular-nums">{value}</dd>
        </div>)}
      </dl>
      {redstone ? <p className="mt-4 text-sm leading-5 text-muted-foreground">
        {complete?'Both approvals were used. Customer charges stayed the same.':'The credit remains on hold until confirmation.'}
      </p> : <div className="mt-4 flex items-center gap-2 text-sm font-medium">
        <Pause className="size-4 text-amber-700 dark:text-amber-300" aria-hidden/>
        <p>Job {data.heldClaim} remains on hold</p>
      </div>}
    </div>
    <div className="min-w-0 rounded-xl border bg-card shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b p-5">
        <div>
          <h2 className="text-base font-semibold" id="timeline-title">Credit recovery timeline</h2>
          <p className="mt-1 text-xs text-muted-foreground">Fictional events · Times in UTC</p>
        </div>
        <span className={cn('rounded-full px-2.5 py-1 text-xs font-semibold',complete
          ? 'bg-emerald-100 text-emerald-950' : 'bg-amber-100 text-amber-950')}>{status}</span>
      </div>
      <ol className="p-4 sm:p-5" aria-labelledby="timeline-title">
        {data.events.map((event,index)=>{
          const {icon:Icon,title,detail} = describe(event)
          const displayDay = index===0 || day(event.at)!==day(data.events[index-1].at)
          return <li key={event.kind} className="relative grid grid-cols-[2rem_minmax(0,1fr)] gap-3 pb-5 last:pb-0">
            {index<data.events.length-1 && <span className="absolute bottom-0 left-4 top-8 border-l" aria-hidden/>}
            <span className={cn('grid size-8 place-items-center rounded-full',event.kind==='interruption'
              ? 'bg-amber-100 text-amber-900' : event.kind==='confirmation'
                ? 'bg-emerald-100 text-emerald-900' : 'bg-muted text-foreground')}>
              <Icon className="size-4" aria-hidden/>
            </span>
            <div>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 pt-1">
                <h3 className="font-semibold">{title}</h3>
                <time className="text-xs tabular-nums text-muted-foreground" dateTime={event.at}>
                  {displayDay && day(event.at)+' · '}{event.at.slice(11,19)}
                </time>
              </div>
              <p className="mt-1 leading-5 text-muted-foreground">{detail}</p>
            </div>
          </li>
        })}
      </ol>
    </div>
  </section>
}

export function CreditRecovery({redstone=false}:{redstone?:boolean}) {
  const state = usePrivateReview<CreditTimeline|RedstoneTimeline>('/api/admin/reconciliation/credit-recovery',
    redstone?parseRedstone:parseTimeline,false,redstone)
  if (state.kind==='ready' && state.data) return <Timeline data={state.data}/>
  const error = state.kind==='denied' || state.kind==='unavailable'
  return <section className="rounded-xl border bg-card p-6" role={error?'alert':'status'}>
    {state.kind==='loading' ? 'Loading credit history…' :
      state.kind==='denied' ? 'This account cannot view credit history.' :
      state.kind==='unavailable' ? 'Credit history could not be verified. Reload to try again.' :
      'No credit recovery history is available.'}
  </section>
}
