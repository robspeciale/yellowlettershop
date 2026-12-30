'use client'

import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { onReviewEnd } from '@/lib/reconciliation/access-signal'
import { ArrowRight, FileText, Inbox, RefreshCw, Search, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { issues, money, type ReviewCommand, type ReviewItem } from '@/lib/reconciliation/contract'
import { Detail, Status } from './detail'
import { CreditRecovery } from './credit-timeline'
import { BatchRecovery } from './batch-timeline'
import { PostageReview } from './postage'
import { BatchingReview } from './batching'
import { usePrivateReview } from './use-private-review'
import { useReview } from './use-review'

const filters = {open:'Open',held:'On hold',resolved:'Resolved',all:'All'} as const
type Filter = keyof typeof filters

function PrivateBatching() {
  // Only probe the existing local staff gate. This exercise never requests a document.
  const access=usePrivateReview('/api/admin/reconciliation/postage')
  if (access.kind==='ready') return <BatchingReview/>
  if (access.kind==='loading') return <p role="status">Checking batching access…</p>
  return <p role="alert">Staff access to batching could not be verified.</p>
}

export function ReconciliationDashboard() {
  // The server also denies this page in production. Exclude the training UI
  // from the production client even when the route bundle is requested directly.
  if (process.env.NODE_ENV==='production') return null
  return <StaffSession/>
}

function StaffSession() {
  // Lock above the keyed panels. A reload must not start another read while sign-out is pending.
  const [ended,setEnded] = useState(false)
  useEffect(()=>onReviewEnd(()=>flushSync(()=>setEnded(true))),[])
  return ended ? <p role="alert">Staff review ended. Sign in again to continue.</p> : <LocalDashboard/>
}

function LocalDashboard() {
  const {queue,error,notice,busy,load} = useReview()
  const [query,search] = useState('')
  const [filter,show] = useState<Filter>('open')
  const [selected,choose] = useState('')
  const [selectedLine,chooseLine] = useState<string>()
  const [view,setView] = useState('Review queue')
  const [revision,reloadHistory] = useState(0)
  const statement = view==='Statement'
  const redstone = view==='Redstone credit'
  const timeline = view==='Credit recovery' || redstone
  const postage = view==='Postage'
  const batchHistory = view==='Batch recovery'
  const batching = view==='Batching' || batchHistory
  const readOnly = timeline || postage || batching
  const details = useRef<HTMLDivElement>(null)
  const rows = queue?.rows ?? []
  const lines = queue?.lines ?? []
  const inGroup = (row:ReviewItem,key:Filter) => key==='all' || row.status===key
  const matching = rows.filter(row=>inGroup(row,filter) &&
    [row.id,row.title,row.owner,row.receipt,issues[row.issue],...lines.filter(line=>row.lineIds.includes(line.id))
      .flatMap(line=>[line.id,line.owner,line.receipt])].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  const row = matching.find(item=>item.id===selected) ?? matching[0]
  const confirmation = !statement && !readOnly && row && notice.startsWith(row.id+' ') ? notice : ''
  const changeView = async (next:string)=>{
    if (next===view) return
    if (readOnly) await load()
    setView(next)
  }
  const clear = () => {show('all');search('')}
  const open = (id:string,lineId?:string) => {
    if (statement) {clear();setView('Review queue')}
    choose(id)
    chooseLine(lineId)
    if (window.matchMedia?.('(max-width: 1023px)').matches) {
      requestAnimationFrame(()=>details.current?.focus())
    }
  }
  const submit = async (command:ReviewCommand) => {
    const fresh = await load(command)
    const item = fresh?.rows.find(entry=>entry.id===command.caseId)
    if (item) {
      choose(item.id)
      if (!inGroup(item,filter)) show(item.status)
    }
  }
  return <div className="mx-auto max-w-6xl space-y-5 text-sm [overflow-wrap:anywhere]">
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Billing reconciliation</h1>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-950">
            <ShieldCheck className="size-4" aria-hidden/>Local simulation
          </span>
        </div>
        <p className="mt-1.5 text-muted-foreground">{batching?'Fictional YLS orders.':redstone?'Fictional Redstone credit.':postage?'Fictional Redstone mailings.':'Fictional AccuZIP statement.'} The pilot is closed. No payments or uploads.</p>
      </div>
      <Button variant="outline" disabled={busy} onClick={()=>readOnly && queue ? reloadHistory(n=>n+1) : load()}>
        <RefreshCw className={cn(busy && 'motion-safe:animate-spin')} aria-hidden/>Reload</Button>
    </header>
    <div role="status" className={cn('text-sm empty:hidden',confirmation && 'rounded-lg bg-emerald-50 p-3 text-emerald-950')}>
      {busy ? (queue?'Updating review…':'Loading local statement…') : confirmation}
    </div>
    {error && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive p-5">
      <span>{error}</span><Button variant="outline" onClick={()=>load()}>Try again</Button>
    </div>}
    {queue && <>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
        <div className="flex items-center gap-3">
          <span className="rounded-lg bg-muted p-2.5"><FileText className="size-5" aria-hidden/></span>
          <div><p className="font-semibold">{batchHistory?'YLS · Batch recovery':batching?'YLS · Batching':redstone?'Redstone · Credit recovery':postage?'Redstone · Postage':'AccuZIP · '+(timeline?'Credit recovery':queue.period)}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{batching?'Private preview':postage?'Read-only comparison':timeline?'Fictional supplier history':
              queue.statement+' · '+lines.length+' statement lines'}</p></div>
        </div>
        <div role="group" aria-label="Reconciliation views" className="flex flex-wrap gap-1 rounded-lg bg-muted p-1">
          {['Review queue','Statement','Credit recovery','Redstone credit','Postage','Batching','Batch recovery'].map(label=><button key={label} disabled={busy} type="button"
            className={cn('rounded-md px-2 py-2 text-xs font-medium focus-visible:ring-2 focus-visible:ring-ring sm:px-3 sm:text-sm',
              view===label?'bg-card shadow-sm':'text-muted-foreground hover:text-foreground')}
            aria-pressed={view===label} onClick={()=>changeView(label)}>{label}</button>)}
        </div>
      </div>
      {batchHistory ? (!busy && <BatchRecovery key={revision}/>) :
        batching ? (!busy && <PrivateBatching key={revision}/>) :
        postage ? (!busy && <PostageReview key={revision}/>) :
        timeline ? (!busy && <CreditRecovery key={view+revision} redstone={redstone}/>) : statement ? <section className="rounded-xl border bg-card shadow-sm">
        <h2 className="border-b p-4 font-semibold">Supplier statement</h2>
        {!lines.length && <p className="p-5 text-muted-foreground">No statement lines available.</p>}
        <div className="divide-y">{lines.map(line=><button type="button" key={line.id} onClick={()=>open(line.job,line.id)}
          disabled={busy} aria-label={'Review '+line.id+' for '+line.job}
          className="grid w-full grid-cols-[1fr_auto] items-center gap-2 p-4 text-left hover:bg-muted/60 sm:grid-cols-[1fr_1fr_1fr_1fr_auto]">
          <span><strong>{line.id}</strong><span className="mt-1 block text-xs text-muted-foreground">{line.job}</span></span>
          <span>{line.receipt}</span><span>{line.owner}</span>
          <span className="text-muted-foreground">{line.rows} addresses</span>
          <span className="flex items-center gap-3 font-semibold tabular-nums">{money(line.cents)}<ArrowRight className="size-4" aria-hidden/></span>
        </button>)}</div>
      </section> : <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(19rem,35%)_minmax(0,1fr)]">
        <aside id="review-queue" aria-label="Review queue" className="min-w-0 scroll-mt-20 overflow-hidden rounded-xl border bg-card shadow-sm">
          <div className="space-y-3 p-4">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 font-semibold"><Inbox className="size-4" aria-hidden/>Cases</h2>
              <span className="text-xs text-muted-foreground">{matching.length} of {rows.length}</span>
            </div>
            <div className="relative">
              <Search className="absolute left-3 top-3 size-4 text-muted-foreground" aria-hidden/>
              <input type="search" placeholder="Search jobs, receipts or owners" aria-label="Search cases" value={query}
                onChange={e=>search(e.target.value)} disabled={busy}
                className="h-10 w-full rounded-md border bg-background pl-9 pr-2 text-base sm:text-sm"/>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(filters) as Filter[]).map(key=><button key={key} aria-pressed={filter===key}
                disabled={busy} type="button" onClick={()=>show(key)}
                className={cn('rounded-md px-2 py-1.5 text-xs font-medium',filter===key?'bg-primary text-primary-foreground':'bg-muted hover:bg-muted/60')}>
                {filters[key]} {rows.filter(item=>inGroup(item,key)).length}</button>)}
            </div>
          </div>
          <div className="max-h-52 divide-y overflow-y-auto overscroll-contain border-t lg:max-h-[34rem]">
            {matching.map(item=><button key={item.id} onClick={()=>open(item.id)} disabled={busy}
              aria-current={row?.id===item.id?'true':undefined}
              className={cn('block w-full space-y-1.5 border-l-[3px] p-3.5 text-left focus-visible:outline focus-visible:-outline-offset-2',
                row?.id===item.id?'border-l-yellow-500 bg-yellow-50 dark:bg-yellow-950/40':'border-l-transparent hover:bg-muted/60')}>
              <span className="flex flex-wrap items-center justify-between gap-1">
                <strong className="font-semibold">{item.title}</strong><Status row={item}/></span>
              <span className="block text-xs text-muted-foreground">{item.id} · {item.receipt??'No local receipt'}</span>
            </button>)}
          </div>
        </aside>
        <div ref={details} tabIndex={-1} className="min-w-0 scroll-mt-20 focus:outline-none">
          {row ? <Detail key={[queue.actor,row.id,row.version].join('/')} row={row} busy={busy} submit={submit}
            initialLine={selectedLine} lines={lines.filter(line=>row.lineIds.includes(line.id))}/> :
            <section className="space-y-3 rounded-xl border p-6"><h2 className="font-semibold">{rows.length?'No matching cases':'No cases to review'}</h2>
              {rows.length>0 && <Button variant="outline" onClick={clear}>Clear filters</Button>}
            </section>}
        </div>
      </div>}
    </>}
  </div>
}
