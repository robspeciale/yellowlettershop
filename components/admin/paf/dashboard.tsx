'use client'

import { useState } from 'react'
import { ListFilter, RefreshCw, Search, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { StaffAction, StaffRow } from '@/lib/paf/contract'
import { cn } from '@/lib/utils'
import { Review, Status, statuses, workspace } from './review'
import { usePafQueue } from './use-paf-queue'

const groups = Object.keys(statuses) as StaffRow['status'][]

function matches(row: StaffRow, status: string, query: string) {
  const fields = [workspace(row), row.supplier, row.details?.company, row.assignee, row.ref.slice(0, 8)]
  return (status === 'all' || row.status === status) &&
    fields.join(' ').toLowerCase().includes(query.trim().toLowerCase())
}

export function PafDashboard() {
  const { queue, busy, error, notice, reload, submit } = usePafQueue()
  const [chosen, choose] = useState('')
  const [filter, setFilter] = useState('all')
  const [query, search] = useState('')
  const rows = queue?.rows ?? []
  const visible = rows.filter(row => matches(row, filter, query))
  const selected = visible.find(row => row.ref === chosen) ?? visible[0]

  const clear = () => {
    setFilter('all')
    search('')
  }
  const apply = async (action: StaffAction) => {
    if (!selected) return
    choose(selected.ref)
    const next = await submit(selected, action)
    const updated = next?.rows.find(row => row.ref === selected.ref)
    // Keep the same case open if an action changes its status or removes its review copy.
    if (updated && !matches(updated, filter, query)) clear()
  }

  return <div className="mx-auto max-w-6xl space-y-4 text-sm [overflow-wrap:anywhere]">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold tracking-tight md:text-3xl">PAF review</h1>
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-950">
            <ShieldCheck className="size-4" aria-hidden />Local simulation
          </span>
        </div>
        <p className="mt-1 text-muted-foreground">Fictional owners only. The pilot is closed. No email, charges or supplier jobs.</p>
      </div>
      <Button variant="outline" disabled={busy} onClick={reload}><RefreshCw aria-hidden />Reload</Button>
    </header>
    {error && <p role="alert" className="rounded-md border border-destructive bg-card p-4">{error}</p>}
    <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs text-muted-foreground">
      <span role="status">{busy ? (queue ? 'Updating the queue…' : 'Loading local requests…') : notice}</span>
      {queue && <span>Reviewer · {queue.actor}</span>}
    </div>
    {queue?.paused && <p role="alert" className="rounded-md bg-amber-100 px-4 py-3 font-medium text-amber-950">
      Review paused. All NCOALink requests remain on hold.
    </p>}
    {queue && <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(15rem,30%)_minmax(0,1fr)]">
      <aside aria-label="PAF requests" className="min-w-0 rounded-lg border bg-card shadow-sm">
        <div className="space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-semibold"><ListFilter aria-hidden className="size-4" />Requests</h2>
            <span className="text-xs tabular-nums text-muted-foreground">{visible.length} of {rows.length}</span>
          </div>
          <select aria-label="Filter by status" value={filter} onChange={e => setFilter(e.target.value)} disabled={busy}
            className="h-10 w-full rounded-md border bg-background px-2 text-base sm:text-sm">
            <option value="all">All statuses ({rows.length})</option>
            {groups.map(status => <option key={status} value={status}>
              {statuses[status][0]} ({rows.filter(row => row.status === status).length})
            </option>)}
          </select>
          <div className="relative">
            <Search className="absolute left-3 top-3 size-4 text-muted-foreground" aria-hidden />
            <input type="search" value={query} onChange={e => search(e.target.value)} disabled={busy}
              aria-label="Search by owner, workspace, supplier or assignee" placeholder="Owner or workspace"
              className="h-10 w-full rounded-md border bg-background pl-9 pr-2 text-base sm:text-sm" />
          </div>
        </div>
        <div className="max-h-48 divide-y overflow-y-auto overscroll-contain border-t lg:max-h-[32rem]">
          {visible.map(row => <button key={row.ref} type="button" disabled={busy} onClick={() => choose(row.ref)}
            aria-current={row === selected ? 'true' : undefined}
            className={cn('block w-full space-y-1 border-l-[3px] p-3 text-left focus-visible:outline focus-visible:-outline-offset-2 focus-visible:outline-ring',
              row === selected ? 'border-l-yellow-500 bg-yellow-50 dark:bg-yellow-950/30' : 'border-l-transparent hover:bg-muted/70')}>
            <span className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground">{row.app === 'yls' ? 'YLS' : 'Tessaras'} · {row.ref.slice(0,8)}</span>
              <Status status={row.status} />
            </span>
            <span className="block font-semibold">{row.details?.company || row.scope}</span>
            <span className="block text-xs text-muted-foreground">{row.supplier} · {row.assignee ?? 'Unassigned'}</span>
          </button>)}
        </div>
      </aside>
      {selected ? <Review key={[queue.actor, selected.ref, selected.revision, queue.paused].join('/')}
        row={selected} busy={busy} paused={queue.paused} submit={apply} /> :
        <div className="space-y-3 rounded-lg border bg-card p-5">
          <h2 className="font-semibold">{rows.length ? 'No matching requests' : 'No requests yet'}</h2>
          {rows.length ? <Button variant="outline" size="sm" onClick={clear}>Clear filters</Button> :
            <p className="text-muted-foreground">Requests appear here when an owner first needs NCOALink verification.</p>}
        </div>}
    </div>}
  </div>
}
