'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { scenarioNames,scenarioTitles,type Scenario,type ShadowView } from '@/lib/fulfillment/shadow-contract'
import type { Submit } from './use-shadow-review'

const dollars=(cents:number)=>(cents/100).toLocaleString('en-US',{style:'currency',currency:'USD'})

export function PilotValidationPanel({state,submit,busy}:{state:ShadowView;submit:Submit;busy:boolean}) {
  const [selected,select]=useState<Scenario>('normal')
  const {batches,spentCents,remainingCents,unresolved,results}=state.budget
  const last=results.at(-1)
  return <details className="rounded-lg border bg-card px-4 py-3 text-sm">
    <summary className="cursor-pointer font-medium">
      Validation simulation · {batches} of 5 batches · {dollars(remainingCents)} left
    </summary>
    <div className="mt-3 space-y-3">
      <p>4 x 6 pilot closed. Validation is included with mailing. Separate purchases and credits are off.</p>
      <div className="grid gap-3 md:grid-cols-2">
        <div className="space-y-1 rounded-md bg-muted/50 p-3">
          <b>Simulated reservations · {dollars(spentCents)} of $20</b>
          <p>One new check per draft. Reusing a verified result costs nothing.</p>
          <p>Estimates include one header. Up to 198 addresses cost $1, 199–999 cost $4 and 1,000 cost $6.</p>
        </div>
        <div className="space-y-1 rounded-md bg-muted/50 p-3">
          <b>Backup coverage · Kim</b>
          <p>Rob handles urgent incidents. Kim covers after 15 minutes without acknowledgment. Escalate unresolved cases at 30 minutes.</p>
          <p>Local review only. No alerts sent. Live coverage still needs a test.</p>
        </div>
      </div>
      {unresolved && <p role="alert" className="font-semibold">New checks are on hold. Match the original receipt first.</p>}
      {state.role==='super_admin' && <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-0 flex-1 font-medium">Fictional draft
          <select className="mt-1 block h-10 w-full rounded-md border bg-background px-2 font-normal"
            value={selected} onChange={event=>select(event.target.value as Scenario)} disabled={busy}>
            {scenarioNames.map(id=><option key={id} value={id}>{scenarioTitles[id]}</option>)}
          </select>
        </label>
        <Button variant="outline" disabled={busy} onClick={()=>submit({type:'simulateValidation',scenario:selected})}>
          Run simulation
        </Button>
      </div>}
      <p className="text-xs text-muted-foreground">Fictional results only. No AccuZIP requests, charges or trial activation.</p>
      {last && <p className="text-xs">Last saved result · {last.reason} Customer fee $0.00 · Credit $0.00</p>}
      {state.events.filter(entry=>entry.details?.startsWith('Fictional check · ')).slice(-3).reverse().map(entry=>
        <p key={entry.version} className="border-t pt-2 text-xs">{entry.details}<br/>{entry.summary}</p>)}
    </div>
  </details>
}
