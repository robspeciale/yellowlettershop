'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Clock3, LockKeyhole, RefreshCw, ShieldCheck } from 'lucide-react'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import type { BackupView } from '@/lib/fulfillment/pilot-coverage'
import { cn } from '@/lib/utils'

type Incident = BackupView['cases'][number]
type Action = 'hold' | 'acknowledge' | 'escalate' | 'note'
type Command = Pick<BackupView,'version'|'evidence'> & {
  action: Pick<Incident,'job'|'revision'|'proof'> & { type:Action; reason:string }
}

const text = z.string().trim().min(1).refine(value => !value.includes('@'))
const timestamp = z.string().refine(value => Number.isFinite(Date.parse(value)))
const viewSchema = z.object({
  version:z.number().int().nonnegative(), evidence:text,
  cases:z.array(z.object({
    job:text, revision:z.number().int().nonnegative(), proof:text.nullable(), label:text, jobId:text,
    payment:text, status:text, incidentAt:timestamp, acknowledgedAt:timestamp.optional(),
    escalatedAt:timestamp.optional(), held:z.boolean(),
    history:z.array(z.object({ at:timestamp, summary:text })),
  })),
})
const recorded = {
  hold:'Hold recorded', acknowledge:'Acknowledgment recorded', escalate:'Escalation recorded', note:'Note added',
}

function useIncidents() {
  const [view,setView] = useState<BackupView>()
  const [busy,setBusy] = useState(true)
  const [error,setError] = useState('')
  const [notice,setNotice] = useState('')
  const pending = useRef<AbortController | null>(null)
  const request = useCallback(async (command?:Command) => {
    if (pending.current) return
    const controller = new AbortController()
    pending.current = controller
    const timer = setTimeout(() => controller.abort(), 20000)
    setBusy(true)
    setNotice('')
    setError('')
    try {
      const response = await fetch('/api/pilot/incidents',{
        cache:'no-store', mode:'same-origin', redirect:'error', signal:controller.signal,
        ...(command && { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(command) }),
      })
      if (pending.current !== controller) return
      if (!response.ok) {
        setView(undefined)
        if (response.status === 401 || response.status === 403) {
          setError('Sign in with an authorized local account, then reload.')
        } else if (response.status === 409) {
          setError('The incident changed. Reload and check its history before acting.')
        } else if (response.status === 400) {
          setError('The record was rejected. Reload and check the incident and reason.')
        } else {
          throw new Error('No confirmed response')
        }
        return
      }
      const next:BackupView = viewSchema.parse(await response.json())
      if (pending.current !== controller) return
      if (controller.signal.aborted || (command && next.version <= command.version)) {
        throw new Error('Unconfirmed version')
      }
      setView(next)
      if (command) setNotice(recorded[command.action.type]+' locally for '+command.action.job+'.')
    } catch {
      if (pending.current !== controller) return
      // Discard the old action targets. Only a fresh read can enable a new attempt.
      setView(undefined)
      setError(command ? 'Save result unknown. Reload and check the history before acting again.' :
        'Could not load the local incident records. Reload to try again.')
    } finally {
      clearTimeout(timer)
      if (pending.current === controller) {
        pending.current = null
        setBusy(false)
      }
    }
  },[])
  useEffect(() => {
    void request()
    return () => {
      pending.current?.abort()
      pending.current = null
    }
  },[request])

  function submit({job,revision,proof}:Incident, type:Action, reason:string) {
    if (!view || busy || error || !reason.trim() || reason.includes('@')) return
    void request({version:view.version, evidence:view.evidence, action:{type,job,revision,proof,reason:reason.trim()}})
  }
  return {view,busy,error,notice,submit,reload:() => request()}
}

const dateFormat = new Intl.DateTimeFormat('en-US',{
  month:'short', day:'numeric', hour:'numeric', minute:'2-digit', second:'2-digit', timeZoneName:'short',
})
function Time({at}:{at:string}) {
  return <time dateTime={at} className="tabular-nums">{dateFormat.format(Date.parse(at))}</time>
}
function deadline(item:Incident, minutes:15|30) {
  return Date.parse(item.incidentAt) + minutes*60000
}
function priority(item:Incident, now:number) {
  if (!item.held) return 'Hold immediately'
  if (!item.escalatedAt && now >= deadline(item,30)) return 'Escalation due'
  if (!item.acknowledgedAt && now >= deadline(item,15)) return 'Backup needed'
  if (!item.acknowledgedAt) return 'Awaiting acknowledgment'
  return item.escalatedAt ? 'Escalated' : 'Acknowledged'
}

type DetailProps = {
  item:Incident
  now:number
  busy:boolean
  submit:ReturnType<typeof useIncidents>['submit']
}

function IncidentDetail({item,now,busy,submit}:DetailProps) {
  const [reason,setReason] = useState('')
  const invalid = reason.includes('@')
  const ack = deadline(item,15)
  const escalation = deadline(item,30)
  const times = [
    {title:'Detected', at:item.incidentAt, overdue:false},
    {title:item.acknowledgedAt?'Acknowledged':'Acknowledge by', at:item.acknowledgedAt ?? new Date(ack).toISOString(),
      overdue:!item.acknowledgedAt && now >= ack},
    {title:item.escalatedAt?'Escalated':'Escalate by', at:item.escalatedAt ?? new Date(escalation).toISOString(),
      overdue:!item.escalatedAt && now >= escalation},
  ]
  return <article className="min-w-0 divide-y rounded-lg border bg-card shadow-sm">
    <div className="space-y-2 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="min-w-0 break-words text-lg font-semibold">{item.job} · {item.label}</h2>
        <span className={cn('inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold',
          item.held?'bg-muted':'bg-rose-100 text-rose-900')}>
          {item.held && <LockKeyhole className="size-3" aria-hidden/>}{item.held?'On hold':'Hold immediately'}
        </span>
      </div>
      <p className="break-words text-sm text-muted-foreground">{item.jobId} · {item.proof?'Revision '+item.revision:'No proof'}</p>
      <p className="break-words text-sm">Payment · {item.payment}<span className="mx-2 text-muted-foreground">/</span>Order · {item.status}</p>
    </div>
    <dl className="grid gap-3 bg-muted/40 p-4 text-sm xl:grid-cols-3">
      {times.map(row => <div key={row.title} className="flex flex-wrap justify-between gap-x-2 xl:block">
        <dt className={cn('text-xs font-medium text-muted-foreground',row.overdue && 'text-rose-800 dark:text-rose-300')}>
          {row.title}{row.overdue && ' · Overdue'}
        </dt>
        <dd><Time at={row.at}/></dd>
      </div>)}
    </dl>
    <fieldset disabled={busy} className="min-w-0 space-y-3 p-4">
      <label className="block text-sm font-medium">
        Reason or note
        <textarea rows={2} maxLength={600} value={reason} onChange={event => setReason(event.target.value)}
          aria-invalid={invalid} aria-describedby="incident-guidance" placeholder="Describe the issue and next check."
          className="mt-1 block w-full rounded-md border bg-background p-2 text-base font-normal sm:text-sm"/>
      </label>
      <p id="incident-guidance" className="text-xs text-muted-foreground">
        {invalid ? <span role="alert" className="text-destructive">Remove contact information before saving.</span> :
          'Use fictional details only. Escalation records a local entry and sends no message.'}
      </p>
      <div className="flex flex-wrap gap-2">
        {!item.held && <Button type="button" size="sm" variant="brand" disabled={invalid || !reason.trim()}
          onClick={() => submit(item,'hold',reason)}><LockKeyhole/>Place hold</Button>}
        {!item.acknowledgedAt && <Button type="button" size="sm" variant={item.held?'brand':'outline'}
          disabled={invalid || !reason.trim()} onClick={() => submit(item,'acknowledge',reason)}>Acknowledge</Button>}
        {!item.escalatedAt && <Button type="button" size="sm" variant={item.held && item.acknowledgedAt?'brand':'outline'}
          disabled={invalid || !reason.trim()} onClick={() => submit(item,'escalate',reason)}>Escalate</Button>}
        <Button type="button" size="sm" variant="outline" disabled={invalid || !reason.trim()}
          onClick={() => submit(item,'note',reason)}>Add note</Button>
      </div>
    </fieldset>
    <section className="space-y-2 p-4" aria-label="Incident history">
      <h3 className="text-sm font-semibold">Incident history</h3>
      {!item.history.length && <p className="text-sm text-muted-foreground">No actions recorded yet.</p>}
      <ol className="divide-y">
        {item.history.slice().reverse().map((entry,index) => <li key={index}
          className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2 text-sm">
          <span className="min-w-0 break-words">{entry.summary}</span>
          <span className="text-xs text-muted-foreground"><Time at={entry.at}/></span>
        </li>)}
      </ol>
    </section>
  </article>
}

export function BackupIncidents() {
  const {view,busy,error,notice,submit,reload} = useIncidents()
  const [selected,choose] = useState('')
  const [now,tick] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()),10000)
    return () => clearInterval(timer)
  },[])
  const item = view?.cases.find(row => row.job === selected) ?? view?.cases[0]
  return <div className="mx-auto max-w-6xl space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Pilot incidents</h1>
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-950">
          <ShieldCheck className="size-4" aria-hidden/>Local rehearsal
        </span>
      </div>
      <Button type="button" variant="outline" size="sm" onClick={reload} disabled={busy}><RefreshCw/>Reload</Button>
    </div>
    <p className="text-sm text-muted-foreground">Fictional orders only. Backup assignment gives no access to live records.</p>
    <div className="flex gap-3 rounded-lg border bg-muted/40 p-4 text-sm">
      <Clock3 className="mt-0.5 size-4 shrink-0" aria-hidden/>
      <div className="space-y-1">
        <p><strong>Hold urgent orders immediately.</strong> Rob Speciale has 15 minutes to acknowledge. Kim takes over if Rob has not responded.</p>
        <p>Escalate unresolved incidents within 30 minutes of detection. Respond to routine delays within four business hours.</p>
      </div>
    </div>
    {error && <p role="alert" className="rounded-lg border border-destructive p-4 text-sm">{error}</p>}
    {(busy || notice) && <p role="status" className="text-sm text-muted-foreground">
      {busy ? (view?'Updating local records…':'Loading local incidents…') : notice}
    </p>}
    {view && !item && <p className="rounded-lg border bg-card p-4 text-sm">No incidents need a response.</p>}
    {view && item && <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside aria-label="Incident queue" className="min-w-0 overflow-hidden rounded-lg border bg-card shadow-sm">
        <h2 className="flex justify-between border-b p-3 text-sm font-semibold">Incident queue
          <span className="font-normal text-muted-foreground">{view.cases.length}</span></h2>
        <div className="max-h-56 divide-y overflow-y-auto lg:max-h-[38rem]">
          {view.cases.map(row => <button type="button" key={row.job} aria-current={item.job === row.job || undefined}
            disabled={busy} onClick={() => choose(row.job)}
            className={cn('block w-full break-words border-l-[3px] p-3 text-left focus-visible:outline focus-visible:-outline-offset-2',
              item.job===row.job?'border-l-yellow-500 bg-yellow-50 dark:bg-yellow-950/30':'border-l-transparent hover:bg-muted/70')}>
            <span className="block text-xs text-muted-foreground">{row.job}</span>
            <span className="block text-sm font-semibold">{row.label}</span>
            <span className="mt-1 block text-xs">{priority(row,now)}</span>
          </button>)}
        </div>
      </aside>
      <IncidentDetail key={item.job+'-'+view.version} item={item} now={now} busy={busy} submit={submit}/>
    </div>}
  </div>
}
