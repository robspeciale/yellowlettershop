'use client'

import { useState } from 'react'
import { ArrowUp, Check, CheckCircle2, Clock3, History, PauseCircle, ShieldCheck, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { holdReasons, issues, money, reasons, type ReviewCommand, type ReviewItem, type StatementLine } from '@/lib/reconciliation/contract'
import { cn } from '@/lib/utils'

const time = (iso:string) => new Date(iso).toLocaleString('en-US',{
  timeZone:'America/New_York',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',
})+' ET'

export function Status({row}:{row:ReviewItem}) {
  const resolved = row.status==='resolved'
  const held = row.status==='held'
  const positive = resolved || (row.issue==='exact' && !held)
  const Icon = resolved?CheckCircle2:held?PauseCircle:positive?Check:row.issue==='variance'?TriangleAlert:Clock3
  return <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-medium',
    positive?'bg-emerald-50 text-emerald-800':held?'bg-slate-100 text-slate-700':
    row.issue==='variance'?'bg-orange-50 text-orange-800':'bg-amber-50 text-amber-900')}>
    <Icon className="size-3.5" aria-hidden />{resolved?'Resolved':held?'On hold':issues[row.issue]}
  </span>
}

function Compare({row,line}:{row:ReviewItem;line?:StatementLine}) {
  const values = [
    ['Job',row.expected===null?null:row.id,line?.job],
    ['Receipt',row.receipt,line?.receipt],
    ['Owner',row.rows===null?null:row.owner,line?.owner],
    ['Addresses',row.rows,line?.rows],
    ['Cost',money(row.expected),line?money(line.cents):null],
  ] as const
  return <div className="overflow-hidden rounded-lg border">
    <table className="w-full table-fixed text-left text-xs sm:text-sm">
      <caption className="sr-only">Reservation and supplier statement comparison</caption>
      <thead className="bg-muted/70 text-muted-foreground"><tr>
        <th scope="col" className="w-[29%] p-2 font-medium sm:px-4">Field</th>
        <th scope="col" className="p-2 font-medium sm:px-3">Reservation</th>
        <th scope="col" className="p-2 font-medium sm:px-3">{line?'Line '+line.id:'Statement'}</th>
      </tr></thead>
      <tbody>{values.map(([field,a,b])=>{
        const different = a!==b
        return <tr key={field} className={cn('border-t tabular-nums',field==='Cost' && 'font-semibold',
          different && 'bg-amber-50 text-amber-950')}>
          <th scope="row" className="p-2 text-left font-medium sm:px-4">{field}</th>
          <td className="p-2 sm:px-3">{a??'—'}</td>
          <td className="p-2 sm:px-3">{b??'—'}{different && <span className="sr-only"> differs</span>}</td>
        </tr>
      })}</tbody>
    </table>
  </div>
}

type DetailProps = {
  row:ReviewItem
  lines:StatementLine[]
  initialLine?:string
  busy:boolean
  submit:(command:ReviewCommand)=>Promise<void>
}

export function Detail({row,lines,initialLine,busy,submit}:DetailProps) {
  const [pending,confirm] = useState<ReviewCommand>()
  const [lineIndex,select] = useState(()=>Math.max(0,lines.findIndex(entry=>entry.id===initialLine)))
  const line = lines[lineIndex]
  const resolved = row.status==='resolved'
  const variance = row.issue==='variance'
  const allowed = !resolved && lines.length===1 && (variance || row.issue==='exact')
  const amount = line && row.expected!==null ? line.cents-row.expected : null
  const holdReason = holdReasons[row.issue]
  const command = (hold:boolean):ReviewCommand=>({
    caseId:row.id,version:row.version,lineId:hold?null:line.id,
    action:hold?'flag':variance?'accept':'match',reason:hold?holdReason:variance?'variance_verified':'receipt_verified',
  })

  return <article className="min-w-0 overflow-hidden rounded-xl border bg-card shadow-sm" aria-label="Case details">
    <div className="space-y-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div><p className="text-xs font-medium tracking-wide text-muted-foreground">{row.id} · {row.owner}</p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight">{row.title}</h2></div>
        <Status row={row}/>
      </div>
      <div><p className="font-medium">{row.stage}</p><p className="mt-1 text-muted-foreground">{row.incident}</p></div>
      {lines.length>1 && <label className="flex flex-wrap items-center gap-2 font-medium">Compare line
        <select className="rounded-md border bg-background p-2" value={lineIndex} onChange={e=>select(Number(e.target.value))}>
          {lines.map((entry,i)=><option key={entry.id} value={i}>{entry.id}</option>)}
        </select></label>}
      <Compare row={row} line={line}/>
      {line && <div className="flex flex-wrap justify-between gap-2 text-sm">
        <span className="text-muted-foreground">{line.detail}</span>
        {amount!==null && amount!==0 && <span className="font-semibold text-orange-800 dark:text-orange-300">
          {amount>0?'+':''}{money(amount)} difference</span>}
      </div>}
      {resolved ? <div className="rounded-lg bg-emerald-50 p-3 text-emerald-950">
        <p className="flex items-center gap-2 font-semibold"><CheckCircle2 className="size-4" aria-hidden/>Cost recorded · {money(row.recorded)}</p>
        <p className="mt-1">Budget retained {money(row.retained)}. Address results remain unapproved.</p>
      </div> : pending ? <div role="group" aria-label="Confirm review" className="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-950">
        <h3 className="font-semibold">{pending.action==='flag'?'Place '+row.id+' on hold?':'Record '+money(line.cents)+' for '+row.id+'?'}</h3>
        <p>{reasons[pending.reason]}. {pending.action==='flag'?'The reservation stays unchanged.':
          'Only the fictional cost changes. This does not approve addresses or create a payment.'}</p>
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy} onClick={()=>submit(pending)}>{busy?'Saving…':pending.action==='flag'?'Confirm hold':'Confirm cost'}</Button>
          <Button disabled={busy} variant="outline" onClick={()=>confirm(undefined)}>Cancel</Button>
        </div>
      </div> : <div className="space-y-3">
        <p className="text-muted-foreground">{row.explanation}</p>
        <div className="flex flex-wrap gap-2">
          {allowed && <Button variant="brand" disabled={busy} onClick={()=>confirm(command(false))}>
            <ShieldCheck aria-hidden/>{variance?'Accept statement cost':'Match receipt'}</Button>}
          {row.status==='open' && <Button variant="outline" disabled={busy} onClick={()=>confirm(command(true))}>
            <PauseCircle aria-hidden/>Place on hold</Button>}
        </div>
      </div>}
    </div>
    <section className="border-t bg-muted/30 p-4 sm:px-5">
      <h3 className="flex items-center gap-2 font-semibold"><History className="size-4" aria-hidden/>Review history</h3>
      <ol className="mt-3 space-y-2 text-xs text-muted-foreground">
        {row.audit.slice().reverse().map(entry=><li key={entry.command.version}>
          <span className="font-medium text-foreground">{reasons[entry.command.reason]}</span>
          {' · '}{entry.actor}{' · '}{time(entry.at)}</li>)}
        <li>{row.stage} · {time(row.occurredAt)}</li>
      </ol>
      <a href="#review-queue" className="mt-4 inline-flex items-center gap-1 font-medium underline lg:hidden">
        <ArrowUp className="size-4" aria-hidden/>Back to queue</a>
    </section>
  </article>
}
