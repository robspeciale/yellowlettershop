'use client'

import { Search } from 'lucide-react'
import { cn } from '@/lib/utils'
import { recommendation,type Case,type ShadowView } from '@/lib/fulfillment/shadow-contract'

const queues = ['All proofs','Action needed','Awaiting proof','Awaiting comparison','Manual review','Corrections',
  'Drafts for review','Awaiting revision','Overdue','Failures','Comparison failed','Receipt missing','Urgent','On hold','Reviewed','Auto-approved'] as const
type Queue=typeof queues[number]
export function overdue(item:Case,now:number) {
  return ['waiting','comparing','revised'].includes(item.status) && Date.parse(item.dueAt)<now
}
export function inQueue(item:Case,queue:Queue,state:ShadowView,now:number) {
  switch(queue) {
    case 'All proofs': return true
    case 'Action needed': return !!item.hold || item.eligibility!=='verified' ||
      ['correction','edited','failed','uncertain'].includes(item.status) || overdue(item,now)
    case 'Awaiting proof': return item.status==='waiting'
    case 'Awaiting comparison': return item.status==='comparing'
    case 'Manual review': return item.status==='ready'||item.status==='failed'||item.eligibility==='unmatched'
    case 'Corrections': return item.status==='edited'||item.status==='correction'
    case 'Drafts for review': return !!item.revisions.at(-1)?.draft && ['correction','edited'].includes(item.status)
    case 'Awaiting revision': return item.status==='revised'
    case 'Overdue': return overdue(item,now)
    case 'Urgent': return !!item.incidentAt
    case 'Failures': return item.status==='failed'||item.status==='uncertain'
    case 'Comparison failed': return item.status==='failed'
    case 'Receipt missing': return item.status==='uncertain'
    case 'On hold': return !!item.hold||item.eligibility!=='verified'||(state.paused && item.status==='ready')
    case 'Reviewed': return item.status==='reviewed'
    case 'Auto-approved': return false
  }
}

export function Grade({grade}:{grade?:string}) {
  return <span className={cn('inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-md px-1.5 text-xs font-semibold',
    grade==='A'?'bg-emerald-100 text-emerald-900':grade==='B'?'bg-blue-100 text-blue-900':
      grade==='D'?'bg-rose-100 text-rose-900':grade?'bg-amber-100 text-amber-950':'bg-muted text-muted-foreground')}
    aria-label={grade?'Grade '+grade:'Ungraded'}>{grade??'–'}</span>
}

type Props={
  state:ShadowView; selected?:string; queue:Queue; search:string; now:number; items:Case[]
  choose:(id:string)=>void; filter:(queue:Queue)=>void; find:(query:string)=>void
}
export function ShadowQueue({state,selected,queue,search,now,items,choose,filter,find}:Props) {
  return <aside className="min-w-0 self-start rounded-lg border bg-card shadow-sm" aria-label="Shadow proof queue">
    <div className="space-y-3 border-b p-3">
      <h2 className="flex items-center justify-between text-sm font-semibold">Review queue
        <span className="text-xs font-normal tabular-nums text-muted-foreground">{items.length} of {state.cases.length}</span></h2>
      <select className="h-9 w-full rounded-md border bg-background px-2 text-sm" value={queue} aria-label="Queue filter"
        onChange={event=>filter(event.target.value as Queue)}>
        {queues.map(q=><option key={q} value={q}>{q} ({state.cases.filter(row=>inQueue(row,q,state,now)).length})</option>)}
      </select>
      <div className="relative"><Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" aria-hidden />
        <input type="search" aria-label="Search proof queue" className="h-9 w-full rounded-md border bg-background pl-8 pr-2 text-sm"
          placeholder="Find an order" value={search} onChange={event=>find(event.target.value)} /></div>
    </div>
    <div className="max-h-[15rem] divide-y overflow-y-auto lg:max-h-[43rem]">
      {items.map(item=>{
        const current=item.id===selected
        const last=item.revisions.at(-1)
        return <button key={item.id} type="button" aria-current={current?'true':undefined} onClick={()=>choose(item.id)}
          className={cn('block w-full border-l-[3px] px-3 py-3 text-left focus-visible:outline focus-visible:-outline-offset-2',
            current?'border-l-yellow-500 bg-yellow-50 dark:bg-yellow-950/30':'border-l-transparent hover:bg-muted/70')}>
          <span className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>{item.id} · Rev {item.revisions.length||'–'}</span><Grade grade={last?.comparison.grade}/></span>
          <span className="block text-sm font-semibold">{item.label}</span>
          <span className="mt-1 block text-xs text-muted-foreground">{overdue(item,now)?'Overdue · ':''}{recommendation(item,state)}</span>
        </button>
      })}
      {!items.length && <p className="p-4 text-sm text-muted-foreground">{queue==='Auto-approved'?'Automatic approvals are disabled.':'No matching proofs.'}</p>}
    </div>
  </aside>
}
export type { Queue }
