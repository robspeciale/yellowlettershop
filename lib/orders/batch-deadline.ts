import { z } from 'zod'
import { defaultBatchPolicy } from '@/lib/orders/batch-policy'
import { beforeProofDeadline } from '@/lib/payments/proof-deadline'

// Simulation only. Production timing, cutoff rules and the printer calendar
// require separate approval. No result grants payment or production authority.
const date = z.string().regex(/^20\d\d-\d{2}-\d{2}$/).refine(value => {
  const timestamp = Date.parse(value)
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0,10)===value
})
const instant = z.string().datetime().max(24).refine(value => date.safeParse(value.slice(0,10)).success)
const clock = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
const calendarSchema = z.object({
  timeZone:z.string().min(1).max(64),
  holidays:z.array(date).max(366),
  intakeCutoff:clock,
  releaseCutoff:clock,
  leadBusinessDays:z.number().int().min(0).max(30),
}).strict()

const request = z.object({
  service:z.enum(['guaranteed','economy']),
  proofApprovedAt:instant.nullable(),
  captureConfirmedAt:instant.nullable(),
  holdExpiresAt:instant.optional(),
  economyDays:z.number().int().min(1).max(30).optional(),
  now:instant,
  matched:z.boolean().optional(),
  calendar:calendarSchema,
}).strict()

export type BatchDeadlineInput = z.infer<typeof request>
export const fictionalBatchCalendar:BatchDeadlineInput['calendar'] = {
  timeZone:'America/New_York', holidays:['2026-12-25','2027-01-01'],
  intakeCutoff:'15:00', releaseCutoff:'14:00', leadBusinessDays:1,
}

export type BatchDeadline = {
  simulation:true
  status:'unready'|'unscheduled'|'waiting'|'approaching'|'due'|'missed'|'review'
  timeZone:string
  mailBy:string|null
  latestReleaseAt:string|null
  reviewOn:string|null
  reviewAt:string|null
  notifyAt:string|null
  decisionOn:string|null
  decisionAt:string|null
  economyPhase:'matching'|'notice'|'staff'|'decision'|null
  mayWait:boolean
  alert:string|null
}

function localClock(timeZone:string) {
  let format:Intl.DateTimeFormat
  try {
    format = new Intl.DateTimeFormat('en-US',{
      timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23',
    })
  } catch (error) {
    if (error instanceof RangeError) return null
    throw error
  }
  return (timestamp:number)=>{
    const parts=Object.fromEntries(format.formatToParts(timestamp).map(p=>[p.type,p.value]))
    return {day:parts.year+'-'+parts.month+'-'+parts.day, time:parts.hour+':'+parts.minute}
  }
}

const dayMs = 86_400_000
function wallTime(day:string,time:string) {
  return Date.parse(day+'T'+time+':00Z')
}

// Probe both sides of a clock change. A repeated or nonexistent local cutoff
// needs a human decision rather than an arbitrary UTC offset.
function releaseInstant(day:string,time:string,local:NonNullable<ReturnType<typeof localClock>>) {
  const target = wallTime(day,time)
  const matches = new Set<number>()
  for (const probe of [target-dayMs,target,target+dayMs]) {
    const wall = local(probe)
    const candidate = target + (probe-wallTime(wall.day,wall.time))
    const converted = local(candidate)
    if (converted.day===day && converted.time===time) matches.add(candidate)
  }
  return matches.size===1 ? [...matches][0] : null
}

// UTC arithmetic here represents calendar labels only. Never add 24 hours
// directly to an order timestamp to determine its next local working day.
function workingDay(start:string,offset:number,holidays:Set<string>) {
  let day = Date.parse(start)
  const direction = offset<0 ? -1 : 1
  let remaining = Math.abs(offset)
  if (remaining) day += direction*dayMs
  while (true) {
    const current = new Date(day)
    const label = current.toISOString().slice(0,10)
    if (current.getUTCDay()!==0 && current.getUTCDay()!==6 && !holidays.has(label)) {
      if (remaining<=1) return label
      remaining--
    }
    day += direction*dayMs
  }
}

// Week zero is the check-in. A late preview shows only the current week.
// Use the same local weekday and clock time even when the UTC offset changes.
export function economyReminder(checkInAt:string,now:string,timeZone:string) {
  if (!instant.safeParse(checkInAt).success || !instant.safeParse(now).success ||
      !calendarSchema.shape.timeZone.safeParse(timeZone).success) return null
  const local = localClock(timeZone)
  const start = Date.parse(checkInAt)
  const current = Date.parse(now)
  if (!local || current<start) return null
  const anchor = local(start)
  const today = local(current)
  const weekMs = 7*dayMs
  const anchorWall = wallTime(anchor.day,anchor.time)+start%60_000
  const currentWall = wallTime(today.day,today.time)+current%60_000
  const week = Math.floor((currentWall-anchorWall)/weekMs)
  const occurrence = (index:number) => {
    if (index===0) return start
    const day = new Date(anchorWall+index*weekMs).toISOString().slice(0,10)
    const minute = releaseInstant(day,anchor.time,local)
    return minute===null ? null : minute+start%60_000
  }
  const due = occurrence(week)
  const next = occurrence(week+1)
  if (week<0 || due===null || next===null || due>current || next<=current) return null
  return {week,dueAt:new Date(due).toISOString(),nextAt:new Date(next).toISOString()}
}

export function projectBatchDeadline(input:BatchDeadlineInput):BatchDeadline {
  const parsed = request.safeParse(input)
  const review:BatchDeadline = {
    simulation:true,status:'review',timeZone:'',mailBy:null,latestReleaseAt:null,mayWait:false,
    reviewOn:null,reviewAt:null,notifyAt:null,decisionOn:null,decisionAt:null,economyPhase:null,
    alert:'Rob, check the simulated approval, capture and calendar before scheduling.',
  }
  if (!parsed.success) return review
  const {calendar,service,proofApprovedAt,captureConfirmedAt,now,matched} = parsed.data
  const {holdExpiresAt,economyDays=defaultBatchPolicy.economyDays} = parsed.data
  const {timeZone,intakeCutoff,releaseCutoff,leadBusinessDays} = calendar
  const local = localClock(timeZone)
  if (!local) return review
  const base = {...review,timeZone}
  const current = Date.parse(now)
  if (proofApprovedAt && Date.parse(proofApprovedAt)>current) return base
  if (holdExpiresAt) {
    // A completed capture remains valid after its original hold expires.
    const approval = proofApprovedAt ? Date.parse(proofApprovedAt) : current
    const capture = captureConfirmedAt ? Date.parse(captureConfirmedAt) : current
    if (!beforeProofDeadline(holdExpiresAt,approval) || capture>=Date.parse(holdExpiresAt)) {
      return {...base,alert:'Rob, review the proof deadline and original payment hold before scheduling.'}
    }
  }
  if (!captureConfirmedAt) return {...base,status:'unready',alert:null}
  const ready = Date.parse(captureConfirmedAt)
  if (!proofApprovedAt || ready<Date.parse(proofApprovedAt) || ready>current) return base

  // A before-cutoff capture can count today. Continuing Economy never
  // resets the original check-in, proof cutoff or payment clock.
  const holidays = new Set(calendar.holidays)
  const start = local(ready)
  const first = workingDay(start.day,start.time>=intakeCutoff ? 1 : 0,holidays)
  if (service==='economy') {
    const milestone = (day:number) => {
      const on = workingDay(first,Math.max(1,day)-1,holidays)
      const midnight = releaseInstant(on,'00:00',local)
      // A shortened window can put a milestone on day one, after midnight.
      return midnight===null ? null : {on,at:Math.max(ready,midnight)}
    }
    const notice = milestone(economyDays-3)
    const staff = milestone(economyDays-1)
    const decision = milestone(economyDays)
    if (!notice || !staff || !decision) return base
    const plan = {
      ...base,notifyAt:new Date(notice.at).toISOString(),
      reviewOn:staff.on,reviewAt:new Date(staff.at).toISOString(),
      decisionOn:decision.on,decisionAt:new Date(decision.at).toISOString(),
    }
    if (matched) return {...base,status:'unscheduled',alert:null}
    // The internal decision phase opens the choices. Matching stays active.
    if (current>=decision.at) return {...plan,economyPhase:'decision',status:'unscheduled',mayWait:true,alert:null}
    if (current>=staff.at) return {...plan,economyPhase:'staff',mayWait:true,
      alert:'Rob, review this unmatched Economy order. No automatic fee or release.'}
    return {...plan,economyPhase:current>=notice.at?'notice':'matching',status:'unscheduled',mayWait:true,alert:null}
  }
  const mailBy = workingDay(first,2,holidays)
  const releaseDay = workingDay(mailBy,-leadBusinessDays,holidays)
  const cutoff = releaseInstant(releaseDay,releaseCutoff,local)
  if (cutoff===null || releaseDay<first || cutoff<ready) {
    return {...base,mailBy,alert:'Rob, verify printer capacity. The proposed lead time leaves no safe release.'}
  }
  const plan = {...base,mailBy,latestReleaseAt:new Date(cutoff).toISOString()}
  if (current>cutoff) return {...plan,status:'missed',alert:'Rob, the release cutoff passed. Review the order immediately.'}
  const today = local(current)
  if (today.day===releaseDay) return {...plan,status:'due',alert:'Rob, check all holds now. Do not wait for another order.'}
  const warning = workingDay(releaseDay,-1,holidays)
  if (today.day>=warning) {
    const mayWait = today.day===warning && today.time<releaseCutoff
    return {...plan,status:'approaching',mayWait,alert:mayWait ?
      'Rob, prepare a fallback before the next printer deadline.' :
      'Rob, arrange individual processing if needed. Do not wait for another order.'}
  }
  return {...plan,status:'waiting',mayWait:true,alert:null}
}
