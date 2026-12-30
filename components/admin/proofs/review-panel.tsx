'use client'

import { useState } from 'react'
import { ChevronRight, FilePenLine, LockKeyhole } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { currentTarget,reviewBlock,type Case,type Revision,type ShadowView } from '@/lib/fulfillment/shadow-contract'
import { Grade } from './shadow-queue'
import type { Submit } from './use-shadow-review'

type Props={item:Case;state:ShadowView;submit:Submit;busy:boolean;available:boolean}
const field='mt-1 w-full rounded-md border bg-background p-2 text-sm'
const card='min-w-0 rounded-lg border bg-card p-4 shadow-sm'

export function ReviewActions({item,state,submit,busy,available}:Props) {
  const last=item.revisions.at(-1)
  const target=currentTarget(item)
  const [draft,setDraft]=useState(last?.draft??'')
  const [changes,setChanges]=useState(false)
  const [reason,setReason]=useState('')
  const lead=state.role==='super_admin'
  const editable=lead||state.rules.adminEditing
  const open=!item.hold && item.eligibility==='verified' && !item.newApproval
  const canDraft=open && last && ['correction','edited'].includes(item.status)
  const changed=draft.trim()!==last?.draft||changes
  const decision=!reviewBlock(item,state)
  return <section className={card} aria-label="Manual shadow review">
    <h3 className="mb-2 text-sm font-semibold">Manual review</h3>
    <p className="mb-3 text-xs text-muted-foreground">Record a local decision. Nothing here can contact Redstone or authorize printing.</p>
    {item.hold && <p className="mb-3 break-words rounded-md bg-amber-100 p-2 text-sm text-amber-950">{item.hold}</p>}
    {item.newApproval && <p className="text-sm">Obtain a new customer approval before continuing.</p>}
    {!editable && <p className="text-sm">Read-only access. A super admin manages this queue.</p>}
    {editable && <fieldset disabled={busy} className="min-w-0 space-y-3">
      {canDraft && <details open>
        <summary className="cursor-pointer text-sm font-medium">Correction draft</summary>
        <textarea className={field} rows={7} maxLength={5000} value={draft} aria-label="Correction draft"
          onChange={event=>setDraft(event.target.value)} />
        <label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={changes}
          onChange={event=>setChanges(event.target.checked)}/>This changes customer-approved content</label>
        {changes && <p className="mt-2 text-xs font-medium">Saving will block this job until the customer approves new content.</p>}
        <Button className="mt-2" size="sm" variant="outline" disabled={!changed||!draft.trim()}
          onClick={()=>submit({type:'edit',...target,draft,changesContent:changes})}><FilePenLine/>Save draft</Button>
      </details>}
      {open && ['waiting','revised','comparing'].includes(item.status) &&
        <Button variant="outline" size="sm" onClick={()=>submit({type:item.status==='comparing'?'compare':'receive',...target})}>
          {item.status==='comparing'?'Load offline comparison':'Load fictional proof'}</Button>}
      {!item.newApproval && <label className="block text-sm font-medium">Review reason
        <textarea className={field} rows={2} maxLength={600} placeholder="Required for decisions and holds" value={reason}
          onChange={event=>setReason(event.target.value)}/></label>}
      {!lead && <p className="text-xs text-muted-foreground">A super admin must record the final review.</p>}
      <div className="flex flex-wrap gap-2">
        {item.incidentAt && !item.acknowledgedAt && <Button size="sm" variant="outline" disabled={!reason.trim()}
          onClick={()=>submit({type:'acknowledge',...target,reason})}>Acknowledge incident</Button>}
        {item.incidentAt && !item.escalatedAt && <Button size="sm" variant="outline" disabled={!reason.trim()}
          onClick={()=>submit({type:'escalate',...target,reason})}>Record escalation</Button>}
        {lead && decision && <Button size="sm" variant="brand" disabled={!available || !reason.trim()}
          onClick={()=>submit({type:'review',...target,reason})}>{last?.comparison.grade==='B'?'Record acceptable difference':'Record acceptable proof'}</Button>}
        {lead && canDraft && <Button size="sm" variant="brand" disabled={!available || changed || !reason.trim() || state.paused}
          onClick={()=>submit({type:'request',...target,reason,draftHash:last.draftHash})}>Mark draft reviewed</Button>}
        {lead && item.status==='uncertain' && open && <Button size="sm" variant="outline" disabled={!reason.trim()}
          onClick={()=>submit({type:'reconcile',...target,reason})}>Match fictional receipt</Button>}
        {!item.hold && <Button variant="outline" size="sm" disabled={!reason.trim()}
          onClick={()=>submit({type:'hold',...target,reason})}><LockKeyhole/>Place hold</Button>}
        {lead && item.hold && !item.newApproval && <Button variant="outline" size="sm" disabled={!reason.trim()}
          onClick={()=>submit({type:'clearHold',...target,reason})}>Clear review hold</Button>}
      </div>
      {canDraft && <p className="text-xs text-muted-foreground">Reviewing a saved draft simulates waiting for a revision. No email is sent.</p>}
    </fieldset>}
  </section>
}

export function Findings({revision,focus,onFocus}:{revision:Revision;focus:number|null;onFocus:(i:number|null)=>void}) {
  const issues=revision.comparison.issues
  return <section className={card} aria-label="Comparison findings">
    <h3 className="text-sm font-semibold">Differences <span className="ml-1 text-muted-foreground">{issues.length}</span></h3>
    {!!revision.resolved && <p className="mt-2 text-xs text-emerald-800 dark:text-emerald-300">{revision.resolved} resolved since the previous revision.</p>}
    {!issues.length && <p className="mt-2 text-sm text-muted-foreground">Both sides match the expected merge for this sample record.</p>}
    <ol className="mt-3 space-y-2">
      {issues.map((issue,i)=><li key={i}>
        <button type="button" aria-pressed={focus===i} onClick={()=>onFocus(focus===i?null:i)}
          className={cn('w-full rounded-md border p-3 text-left text-xs hover:bg-muted/50',
            focus===i && 'border-yellow-600 bg-yellow-50 dark:bg-yellow-950/30')}>
          <span className="flex items-center gap-2 font-medium">
            <Grade grade={issue.severity}/>{i+1}. {issue.page===1?'Front':'Back'} · {issue.location.split(' (')[0]}
            <ChevronRight className="ml-auto size-4" aria-hidden/>
          </span>
          <span className="my-2 block break-words text-muted-foreground">{issue.location}</span>
          <span className="block break-words"><b>Expected</b> {issue.expected}</span>
          <span className="mt-1 block break-words"><b>Found</b> {issue.actual}</span>
        </button>
      </li>)}
    </ol>
  </section>
}

export function History({state,item}:{state:ShadowView;item:Case}) {
  const entries=state.events.filter(entry=>!entry.job||entry.job===item.id)
  return <details className={card}>
    <summary className="cursor-pointer text-sm font-semibold">Proof and review history</summary>
    <div className="mt-3 space-y-3 text-xs">
      {item.revisions.map((rev,i)=><div key={i} className="space-y-1 border-t pt-3">
        <b>Revision {i+1} · {new Date(rev.receivedAt).toLocaleString()} · Grade {rev.comparison.grade}</b>
        <p>Original grade {rev.originalGrade} · Engine {rev.comparison.engineVersion} · {rev.comparison.ruleVersion} · Settings v{rev.rulesVersion}</p>
        <p>{rev.introduced} new · {rev.remaining} recurring · {rev.resolved} resolved</p>
        <div className="break-all font-mono text-muted-foreground">
          <p>Original SHA-256 {rev.comparison.originalSha256}</p><p>Proof SHA-256 {rev.comparison.proofSha256}</p>
          <p>List SHA-256 {rev.comparison.listRevision}</p>
        </div>
        {rev.draft && <details><summary className="cursor-pointer">Local draft · unsent</summary>
          <p className="whitespace-pre-wrap break-words py-2">{rev.draft}</p></details>}
      </div>)}
      {!entries.length && <p>No review actions recorded for this example.</p>}
      {entries.slice().reverse().map(row=><div className="space-y-1 border-t pt-2" key={row.version}>
        <b>{row.summary}</b>
        <p>{new Date(row.at).toLocaleString()} · {row.actor} · Settings v{row.rulesVersion}{row.revision?' · Rev '+row.revision:''}</p>
        {row.details && <p className="whitespace-pre-wrap break-words">{row.details}</p>}
      </div>)}
    </div>
  </details>
}
