'use client'

import { Button } from '@/components/ui/button'
import { money } from '@/lib/reconciliation/contract'
import type { EconomyAction, EconomyInput, EconomyReview } from '@/lib/orders/economy-choices'

export type EconomyProps = {
  input:EconomyInput
  review:EconomyReview
  act:(action:EconomyAction)=>void
}

const actionStyle='h-auto max-w-full whitespace-normal py-2'
const statusLabels={
  held:'On hold for review',waiting:'Looking for a match',matched:'Matched',
  decision:'Economy check-in',payment:'Priority payment pending',priority:'Priority payment confirmed',
  cancelled:'Cancelled',waived:'Scheduled for individual processing',
}
const noticeLabels={early:'Customer update',staff:'Staff alert','check-in':'Customer check-in',weekly:'Weekly reminder'}

function calendarDate(value:string,timeZone:string) {
  return new Date(value).toLocaleDateString('en-US',{timeZone,month:'short',day:'numeric',year:'numeric'})
}

export function CustomerEconomy({input,review,act}:EconomyProps) {
  const {status,decisionKey:key,deadline,notification,priority}=review
  const {order,policy,now}=input
  const actor={verified:true,tenant:order.tenant,customer:order.customer}
  const fee=money(policy.feeCents)
  if (status==='matched') return null
  return <div className="space-y-3">
    {status==='waiting'||status==='decision'
      ? <>
          <p>Matching continues indefinitely without a reply. We won’t charge a fee or cancel because you haven’t replied.</p>
          {status==='waiting' && <p>We’ll check in on {deadline.decisionOn} if you’re still waiting, then remind you weekly.</p>}
          {review.continuedAt && <p className="font-semibold">You chose to keep waiting at no charge. You can still upgrade or cancel.</p>}
          {review.nextReminderAt && <p>Next reminder if still waiting · {calendarDate(review.nextReminderAt,input.calendar.timeZone)}</p>}
        </>
      : <p className="font-semibold">{statusLabels[status]}</p>}
    {notification && <div className="space-y-1 rounded-lg bg-muted p-3">
      <h4 className="font-medium">Notification preview</h4>
      <p>{notification}</p>
    </div>}
    {status==='decision' && key && <div className="space-y-3">
      <div className="flex flex-col items-start gap-2">
        <Button className={actionStyle} variant="outline" disabled={!!review.continuedAt} onClick={()=>act({type:'continue',key,actor})}>
          Continue waiting at no charge
        </Button>
        {priority?.mailBy && <Button className={actionStyle} onClick={()=>act({type:'priority',key,actor})}>
          <span>Choose Priority for {fee} · <span className="whitespace-nowrap">Mail by {priority.mailBy}</span></span>
        </Button>}
        <Button className={actionStyle} variant="outline" onClick={()=>act({type:'cancel',key,actor})}>
          Cancel for a full refund of {money(input.revenueCents)}
        </Button>
      </div>
    </div>}
    {status==='payment' && key && <div className="space-y-2">
      <p>One {fee} fee. Mail by {priority?.mailBy} if payment is confirmed now.</p>
      <Button className={actionStyle} onClick={()=>act({type:'confirm',key,receipt:'SIM-FEE-1',amountCents:policy.feeCents,
        expiresAt:new Date(Date.parse(now)+86400000).toISOString()})}>Simulate payment of {fee}</Button>
    </div>}
    {status==='priority' && <p>One {money(review.feeCents)} fee confirmed. {priority?.status==='missed'
      ? 'On hold for review. The processing cutoff passed.' : 'Mail by '+priority?.mailBy+'.'}</p>}
    {status==='waived' && <p>No extra charge. Final approvals are pending.</p>}
    {status==='cancelled' && <p>Simulated full refund · {money(review.refundCents)}</p>}
    <p className="text-xs leading-5 text-muted-foreground">Practice only. No messages, charges or refunds.</p>
  </div>
}

export function StaffEconomy({input,review,act}:EconomyProps) {
  const {status,waiver,canWaive,decisionKey:key,priority,alert}=review
  const open=status==='waiting'||status==='decision'
  const zone=input.calendar.timeZone
  return <section className="space-y-2 rounded-lg border p-4" aria-label="Economy decisions" aria-live="polite">
    <h4 className="font-semibold">{statusLabels[status]}</h4>
    {open && <p>First check-in · {review.deadline.decisionOn}. Keep matching without a reply.</p>}
    {open && review.continuedAt && <p>Customer chose to keep waiting on {calendarDate(review.continuedAt,zone)}.</p>}
    {open && review.nextReminderAt && <p>Next reminder if still waiting · {calendarDate(review.nextReminderAt,zone)}</p>}
    {!open && status!=='held' && <p>Economy reminders stopped.</p>}
    {review.notification && <p>Customer notification ready for preview. Nothing sent.</p>}
    {review.history.length>0 && <details>
      <summary className="font-medium">Local notification history ({review.history.length})</summary>
      <ul aria-label="Recorded previews">
        {review.history.map(event=><li key={event.kind+event.dueAt}>
          {noticeLabels[event.kind]} · {calendarDate(event.at,zone)}
        </li>)}
      </ul>
    </details>}
    {alert && <p className="rounded-md bg-amber-50 p-3 text-amber-950">{alert}</p>}
    {priority?.latestReleaseAt && <p>Priority mail by {priority.mailBy} · Release cutoff {new Date(priority.latestReleaseAt)
      .toLocaleString('en-US',{timeZone:priority.timeZone,month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'})}</p>}
    {open && <>
      <p>Fictional revenue {money(input.revenueCents)} · Individual cost {money(input.individualCostCents)}</p>
      <p>Estimated profit without fee · <strong>{money(review.profitCents)}</strong></p>
      {canWaive && key ? <Button className={actionStyle} variant="outline" onClick={()=>act({type:'waive',key,
        actor:{id:'SIM-ADMIN',role:'admin',verified:true}})}>Waive {money(input.policy.feeCents)} and schedule individually</Button> :
        <p>Waiver unavailable. A positive estimate and a fee are required.</p>}
    </>}
    {waiver && <p>Waived {money(waiver.feeCents)} · {waiver.by} · {waiver.at} · Estimated profit {money(waiver.profitCents)}</p>}
    {status==='cancelled' && <p>Simulated full refund · {money(review.refundCents)}</p>}
    <p className="text-xs leading-5 text-muted-foreground">Local rehearsal only. All supplier approvals stay manual.</p>
  </section>
}
