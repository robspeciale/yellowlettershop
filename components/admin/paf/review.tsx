import { useState } from 'react'
import { ClipboardCheck, History, UserRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { StaffAction, StaffRow } from '@/lib/paf/contract'
import { cn } from '@/lib/utils'

export const statuses = {
  needs_details: ['Needs details', 'bg-amber-100 text-amber-950'],
  ready: ['Ready', 'bg-sky-100 text-sky-950'],
  pending: ['Pending', 'bg-violet-100 text-violet-950'],
  verified: ['Verified', 'bg-emerald-100 text-emerald-950'],
  review: ['Needs review', 'bg-orange-100 text-orange-950'],
  expired: ['Expired', 'bg-slate-200 text-slate-900'],
  revoked: ['Revoked', 'bg-rose-100 text-rose-950'],
} satisfies Record<StaffRow['status'], [string, string]>

const commands: Record<StaffAction, { label: string; confirm?: string }> = {
  link: { label: 'Verify owner and link', confirm: 'Confirm the actual list owner and the representative’s authority for this workspace against the fictional directory.' },
  claim: { label: 'Assign to me' },
  begin: { label: 'Start simulated send', confirm: 'Confirm that this owner has no pending request in the simulation. This step locks the send for other operators.' },
  sent: { label: 'Mark as sent' },
  uncertain: { label: 'Flag uncertain send' },
  resolve: { label: 'Confirm existing request', confirm: 'Confirm that you found the original pending request in the simulation. Do not send a second request.' },
  check: { label: 'Record pending check' },
  approve: { label: 'Record verified approval', confirm: 'Confirm the owner’s approval in the AccuZIP6 simulation. A transaction ID alone is insufficient.' },
  withdraw: { label: 'Withdraw approval', confirm: 'This blocks every linked workspace for this owner on the selected supplier account. Confirm the simulated withdrawal.' },
  renew: { label: 'Start renewal', confirm: 'Pause move updates for this owner in all linked workspaces until staff verify fresh approval? Renewal keeps the same PAF ID and starts a new 365-day term. Unused days do not carry over.' },
}

const dateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York',
})

function stamp(date: string | null) {
  return date ? <time dateTime={date}>{dateFormat.format(new Date(date))}</time> : '—'
}

export function Status({ status }: Pick<StaffRow, 'status'>) {
  const [label, style] = statuses[status]
  return <span className={cn('inline-flex shrink-0 rounded-md px-2 py-1 text-xs font-semibold', style)}>{label}</span>
}

export function workspace(row: StaffRow) {
  return (row.app === 'yls' ? 'YLS' : 'Tessaras') + ' · ' + row.scope
}

interface Props {
  row: StaffRow
  busy: boolean
  paused: boolean
  submit: (action: StaffAction) => void
}

function Actions({ row, busy, paused, submit }: Props) {
  const [confirm, setConfirm] = useState<StaffAction>()
  const pending = confirm && row.actions.includes(confirm) ? confirm : undefined
  if (paused || !row.actions.length) return null
  return pending ? <div className="space-y-3 rounded-md border bg-background p-3">
    <p role="status" className="text-sm">{commands[pending].confirm}</p>
    <div className="flex flex-wrap gap-2">
      <Button variant={pending === 'withdraw' ? 'destructive' : 'default'} disabled={busy}
        onClick={() => { setConfirm(undefined); submit(pending) }}>Confirm</Button>
      <Button variant="outline" disabled={busy} onClick={() => setConfirm(undefined)}>Cancel</Button>
    </div>
  </div> : <div className="flex flex-wrap gap-2">
    {row.actions.map((action, index) => <Button key={action}
      variant={action === 'withdraw' || action === 'uncertain' || index > 0 ? 'outline' : 'default'}
      className={cn('h-auto min-h-10 whitespace-normal', action === 'withdraw' && 'text-rose-800 dark:text-rose-300')}
      disabled={busy} onClick={() => commands[action].confirm ? setConfirm(action) : submit(action)}>
      {commands[action].label}
    </Button>)}
  </div>
}

export function Review(props: Props) {
  const { row } = props
  const d = row.details
  return <article aria-label="Selected request" className="min-w-0 divide-y rounded-lg border bg-card shadow-sm">
    <header className="flex flex-wrap items-start justify-between gap-2 p-4 sm:p-5">
      <div className="min-w-0">
        <p className="mb-1 text-xs font-medium text-muted-foreground">{workspace(row)} · {row.supplier} · Revision {row.revision}</p>
        <h2 className="text-xl font-semibold tracking-tight">{d?.company || 'Request ' + row.ref.slice(0, 8)}</h2>
      </div>
      <Status status={row.status} />
    </header>
    <section className="space-y-3 bg-muted/30 p-4 sm:p-5">
      <h3 className="flex items-center gap-2 text-sm font-semibold"><ClipboardCheck className="size-4" aria-hidden />Next action</h3>
      {props.paused ? <p>Wait for reconciliation before taking any action.</p> : <p>{row.nextAction}</p>}
      {row.reason && <p className="rounded-md bg-amber-100 px-3 py-2 text-amber-950">{row.reason}</p>}
      <Actions {...props} />
    </section>
    <section className="space-y-3 p-4 sm:p-5">
      <h3 className="flex items-center gap-2 font-semibold"><UserRound className="size-4" aria-hidden />Mail List Owner</h3>
      {d ? <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
        <div><dt className="text-xs text-muted-foreground">Contact</dt><dd>{d.firstName} {d.lastName} · {d.title}</dd></div>
        <div><dt className="text-xs text-muted-foreground">NAICS</dt><dd>{d.naics}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Approval email</dt><dd>{d.email}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Phone</dt><dd>{d.phone}</dd></div>
        <div className="sm:col-span-2"><dt className="text-xs text-muted-foreground">Physical address</dt>
          <dd>{d.street}, {d.city}, {d.state} {d.zip}</dd></div>
      </dl> : <p className="text-muted-foreground">This request has no review copy.</p>}
    </section>
    <section className="space-y-3 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-semibold"><History className="size-4" aria-hidden />Activity</h3>
        <span className="text-xs text-muted-foreground">Eastern time</span>
      </div>
      <dl className="grid gap-4 tabular-nums sm:grid-cols-2">
        <div><dt className="text-xs text-muted-foreground">Assigned to</dt><dd>{row.assignee ?? 'Unassigned'}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Sent</dt><dd>{stamp(row.sentAt)}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Last check</dt><dd>{stamp(row.lastCheck)}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Simulated expiry</dt><dd>{stamp(row.expiresAt)}</dd></div>
      </dl>
    </section>
  </article>
}
