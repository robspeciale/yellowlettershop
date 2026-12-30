'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import type { ShadowView } from '@/lib/fulfillment/shadow-contract'
import type { Submit } from './use-shadow-review'

export function ReviewSettings({state,busy,submit}:{state:ShadowView;busy:boolean;submit:Submit}) {
  const [rules,setRules]=useState(state.rules)
  const [reason,setReason]=useState('')
  const lead=state.role==='super_admin'
  const valid=Number.isInteger(rules.maxSpecks)&&rules.maxSpecks>=0&&rules.maxSpecks<=8 &&
    Number.isInteger(rules.maxChannelDelta)&&rules.maxChannelDelta>=0&&rules.maxChannelDelta<=2
  return <section aria-label="Shadow review settings" className="rounded-lg border bg-card p-4 text-sm shadow-sm">
    <h2 className="font-semibold">Review rules · Version {state.rulesVersion}</h2>
    <p className="mt-1 text-xs text-muted-foreground">Limits apply only to background noise outside the bleed, across both sides. Text and postal details must match exactly.</p>
    <fieldset className="my-4 grid gap-4 md:grid-cols-2" disabled={!lead || busy}>
      {([['maxSpecks','Maximum changed pixels',8],['maxChannelDelta','Maximum channel difference',2]] as const).map(([key,title,max])=>
        <label key={key} className="flex items-center justify-between gap-2">{title} (0–{max})
          <input type="number" min="0" max={max} required className="w-20 rounded-md border bg-background p-2"
            value={Number.isNaN(rules[key])?'':rules[key]} onChange={e=>setRules({...rules,[key]:e.target.valueAsNumber})}/>
        </label>)}
      {([['recommendMinor','Recommend acceptance for eligible grade B proofs'],
        ['adminEditing','Allow admins to edit drafts and place holds'],
        ['showReminders','Show overdue reminders on the dashboard'],
        ['previewEmail','Show a local email alert preview']] as const).map(([key,title])=>
        <label key={key} className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={rules[key]}
          onChange={e=>setRules({...rules,[key]:e.target.checked})}/>{title}</label>)}
    </fieldset>
    <p className="text-xs text-muted-foreground">Only super admins can change rules, clear holds and record final reviews. Automatic approval and email delivery stay disabled.</p>
    <label className="mt-4 block text-xs font-medium">Reason for this change
      <input className="mt-1 h-9 w-full rounded-md border bg-background px-3 text-sm" value={reason} maxLength={600}
        onChange={event=>setReason(event.target.value)} /></label>
    <div className="mt-3 flex flex-wrap gap-2">
      {lead && <Button size="sm" disabled={busy || !reason.trim() || !valid || JSON.stringify(rules)===JSON.stringify(state.rules)}
        onClick={()=>submit({type:'rules',rules,reason})}>Save review rules</Button>}
      <Button size="sm" variant={state.paused?'outline':'destructive'} disabled={busy||!reason.trim()||(state.paused&&!lead)}
        onClick={()=>submit({type:state.paused?'resume':'pause',reason})}>{state.paused?'Resume recommendations':'Pause all recommendations'}</Button>
    </div>
  </section>
}
