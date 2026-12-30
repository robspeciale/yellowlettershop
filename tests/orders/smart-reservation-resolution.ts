// Test-only staff authority. It can confirm one existing assignment and has
// no access to the planner's reservation, dispatch or payment functions.
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdirSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { fingerprint, ReviewConflict } from '@/lib/reconciliation/journal'
import { active, read, requireReview, seal, staffFiles } from '../reconciliation/credit-resolution'
import { stopAfterSpend } from './smart-reservation-recovery'

export const batchReviewer=Symbol('independent fictional reservation reviewer')
export const secondBatchReviewer=Symbol('second fictional reservation reviewer')
export const reviewStages=['review-required','review-pending','review-interrupted','review-recovering'] as const
export type ReviewStage=typeof reviewStages[number]
type Write=(path:string,value:string)=>void
type Position={dir:string;slot:string;head:string;generation:number}
type Facts={
  owner:string;operationId:string;reservationId:string;queue:string;key:string;snapshot:string;ids:string[]
}
type Case=Position & {facts:Facts}
const id=z.string().uuid()
const stamp=z.number().int().positive().safe()
const digest=z.string().regex(/^[a-f0-9]{64}$/)
const hash=(value:unknown)=>fingerprint(JSON.stringify(value))
const incident=z.object({id,identity:digest,openedAt:stamp}).strict()
const observation=z.object({id,observedAt:stamp})
const details=observation.extend({
  hold:id,identity:digest,workspace:z.literal('SIM-YLS'),status:z.literal('reserved'),
  position:z.string(),acceptance:digest,interruption:digest.optional(),queue:z.string(),
  snapshot:digest,key:z.string(),operationId:id,owner:z.string(),reservationId:id,ids:z.array(z.string()).min(1),
}).strict()
const observationRecord=z.object({body:details,seal:digest}).strict()
const primary='SIM-BATCH-REVIEWER'
const secondary='SIM-BATCH-SECOND-REVIEWER'
const approval=z.object({
  id,hold:id,identity:digest,evidence:digest,issuedAt:stamp,
  action:z.literal('confirm-existing'),reviewer:z.enum([primary,secondary]),
}).strict()
const ticket=z.object({body:approval,seal:digest}).strict()
const confirmation=z.object({evidence:observationRecord,approval:ticket,confirmedAt:stamp}).strict()
const decision=z.object({body:confirmation,seal:digest}).strict()
const consumption=z.object({evidence:observationRecord,approval:ticket,spentAt:stamp,pid:stamp}).strict()
const stopped=z.object({spent:digest,pid:stamp,at:stamp}).strict()

// Each later rollback at the same checkpoint needs a distinct case.
function authority(p:Position) {
  return p.dir+'.staff-'+p.slot+'-'+p.generation
}

export function reviewMarker(slot:string,generation:number,stage:ReviewStage) {
  return slot+(generation===1?'':'.'+generation)+'.'+stage
}

function identity(p:Position) {
  return hash(['SIM-YLS',p.dir,p.slot,p.head,p.generation])
}

function signed<T extends object>(dir:string,body:T) {
  return {body,seal:seal(dir,body)}
}

export function openIncident(p:Position,write:Write) {
  const dir=authority(p)
  mkdirSync(dir,{mode:0o700})
  write(join(dir,'key'),randomBytes(32).toString('hex'))
  const body=incident.parse({id:randomUUID(),identity:identity(p),openedAt:Date.now()})
  write(join(dir,'hold'),JSON.stringify(signed(dir,body)))
}

function current(p:Position) {
  const dir=authority(p)
  const saved=z.object({body:incident,seal:digest}).strict().parse(read(dir,'hold'))
  requireReview(saved.body.identity===identity(p) && saved.seal===seal(dir,saved.body))
  return saved.body
}

function evidenceFor(p:Case,ref:z.infer<typeof observation>,stop?:Stop) {
  const hold=current(p)
  requireReview(ref.observedAt>=hold.openedAt)
  if(stop) requireReview(ref.observedAt>=stop.at && ref.id!==stop.observation)
  return signed(desk(p,stop),details.parse({...ref,hold:hold.id,identity:hold.identity,workspace:'SIM-YLS',
    ...(stop?{interruption:stop.digest}:{}),
    status:'reserved',position:p.slot,acceptance:p.head,...p.facts}))
}

function checkEvidence(p:Case,supplied:unknown,at:number,stop?:Stop) {
  const ref=z.object({body:observation}).safeParse(supplied)
  requireReview(ref.success && active(ref.data.body.observedAt,at))
  const expected=evidenceFor(p,ref.data.body,stop)
  requireReview(isDeepStrictEqual(supplied,expected))
  return expected
}

function validate(p:Case,evidence:unknown,token:unknown,at:number,stop?:Stop) {
  const parsed=ticket.safeParse(token)
  requireReview(parsed.success)
  const {body,seal:tag}=parsed.data
  const hold=current(p)
  requireReview(tag===seal(desk(p,stop),body) && body.hold===hold.id && body.identity===hold.identity &&
    body.reviewer===(stop?secondary:primary) && body.id!==stop?.approval &&
    active(body.issuedAt,at) && body.evidence===hash(checkEvidence(p,evidence,body.issuedAt,stop)))
  // Persist exactly the verified representation, even if a transport
  // changed the order of object properties.
  return {approval:parsed.data,evidence:checkEvidence(p,evidence,at,stop)}
}

type Stop={at:number;digest:string;observation:string;approval:string}
const secondDesk=(p:Position)=>authority(p)+'.second'
const desk=(p:Position,stop?:Stop)=>stop?secondDesk(p):authority(p)

// Recheck the decision at consumption time, including on a cold read long
// after the five-minute window for presenting a new approval.
function spent(p:Position,stop?:Stop) {
  const dir=desk(p,stop)
  const saved=z.object({body:consumption,seal:digest}).strict().parse(read(dir,'spent'))
  const {evidence,approval:token,spentAt}=saved.body
  const hold=current(p)
  const {body}=evidence
  requireReview(saved.seal===seal(dir,saved.body) && token.seal===seal(dir,token.body) &&
    token.body.identity===hold.identity && token.body.hold===hold.id &&
    token.body.reviewer===(stop?secondary:primary) && token.body.id!==stop?.approval &&
    body.hold===hold.id && body.identity===hold.identity && body.acceptance===p.head && body.position===p.slot &&
    body.interruption===stop?.digest && body.id!==stop?.observation &&
    body.observedAt>=(stop?.at??hold.openedAt) && active(body.observedAt,token.body.issuedAt) &&
    active(body.observedAt,spentAt) && active(token.body.issuedAt,spentAt) &&
    token.body.evidence===hash(evidence) && evidence.seal===seal(dir,body))
  return {saved,observation:body.id}
}

function verifiedStop(p:Position):Stop {
  requireReview(staffFiles(authority(p))==='hold|key|spent')
  const first=spent(p)
  const dir=secondDesk(p)
  const record=z.object({body:stopped,seal:digest}).strict().parse(read(dir,'stop'))
  const {body}=record
  requireReview(record.seal===seal(dir,body) && body.spent===hash(first.saved) &&
    body.pid===first.saved.body.pid && body.at>=first.saved.body.spentAt)
  return {at:body.at,digest:hash(record),observation:first.observation,approval:first.saved.body.approval.body.id}
}

export function verifyResolution(p:Position) {
  const normal=staffFiles(authority(p))==='confirmed|hold|key|spent'
  const stop=normal?undefined:verifiedStop(p)
  const dir=desk(p,stop)
  if(stop) requireReview(staffFiles(dir)==='confirmed|key|spent|stop')
  const consumed=spent(p,stop).saved.body
  const saved=decision.parse(read(dir,'confirmed'))
  requireReview(saved.seal===seal(dir,saved.body) && saved.body.confirmedAt>=consumed.spentAt &&
    isDeepStrictEqual(saved.body.approval,consumed.approval) && isDeepStrictEqual(saved.body.evidence,consumed.evidence))
}

function move(p:Position,from:ReviewStage,to:ReviewStage|'confirmed') {
  const marker=(stage:ReviewStage)=>join(p.dir,reviewMarker(p.slot,p.generation,stage))
  const target=to==='confirmed'?join(p.dir,p.slot+'.confirmed-'+p.generation):marker(to)
  try { renameSync(marker(from),target) }
  catch(error) {
    if((error as NodeJS.ErrnoException).code!=='ENOENT') throw error
    throw new ReviewConflict('Reservation approval already consumed.')
  }
}

export function staffResolution(verify:(stage:ReviewStage)=>Case,write:Write,root:string) {
  function authorize(session:unknown,second:boolean,pending=false) {
    requireReview(process.env.NODE_ENV==='test' && session===(second?secondBatchReviewer:batchReviewer))
    const p=verify(second?(pending?'review-recovering':'review-interrupted'):(pending?'review-pending':'review-required'))
    const stop=second?verifiedStop(p):undefined
    requireReview(staffFiles(desk(p,stop))===(second?'key|stop':'hold|key'))
    return {p,stop}
  }

  function actions(second:boolean) {
    function evidence(session:unknown) {
      const {p,stop}=authorize(session,second)
      return evidenceFor(p,{id:randomUUID(),observedAt:Date.now()},stop)
    }

    function issue(session:unknown,supplied:unknown) {
      const {p,stop}=authorize(session,second)
      const issuedAt=Date.now()
      const hold=current(p)
      const body=approval.parse({id:randomUUID(),hold:hold.id,identity:hold.identity,
        evidence:hash(checkEvidence(p,supplied,issuedAt,stop)),issuedAt,
        action:'confirm-existing',reviewer:second?secondary:primary})
      return signed(desk(p,stop),body)
    }

    function confirm(session:unknown,supplied:unknown,token:unknown,afterSpend?:()=>never) {
      const initial=authorize(session,second)
      const {p,stop}=initial
      const accepted=validate(p,supplied,token,Date.now(),stop)
      const pending=second?'review-recovering':'review-pending'
      move(p,second?'review-interrupted':'review-required',pending)
      requireReview(isDeepStrictEqual(authorize(session,second,true),initial))
      const spentAt=Date.now()
      validate(p,accepted.evidence,accepted.approval,spentAt,stop)
      const dir=desk(p,stop)
      const receipt=consumption.parse({...accepted,spentAt,pid:process.pid})
      write(join(dir,'spent'),JSON.stringify(signed(dir,receipt)))
      if(afterSpend) afterSpend()
      requireReview(isDeepStrictEqual(verify(pending),p) && isDeepStrictEqual(spent(p,stop).saved.body,receipt))
      const audit=signed(dir,confirmation.parse({...accepted,confirmedAt:Date.now()}))
      write(join(dir,'confirmed'),JSON.stringify(audit))
      verifyResolution(p)
      move(p,pending,'confirmed')
      return 'confirmed-existing' as const
    }
    return {evidence,issue,confirm}
  }

  // Only this supervisor can transition a pending hold into second review.
  // The child's durable receipt must match the exact request we gave it.
  function interrupt(session:unknown,supplied:unknown,token:unknown) {
    const {p}=authorize(session,false)
    const accepted=validate(p,supplied,token,Date.now())
    const pid=stopAfterSpend(root,accepted.evidence,accepted.approval)
    requireReview(isDeepStrictEqual(verify('review-pending'),p) && staffFiles(authority(p))==='hold|key|spent')
    const first=spent(p).saved
    requireReview(first.body.pid===pid && isDeepStrictEqual(first.body.evidence,accepted.evidence) &&
      isDeepStrictEqual(first.body.approval,accepted.approval))
    const dir=secondDesk(p)
    mkdirSync(dir,{mode:0o700})
    write(join(dir,'key'),randomBytes(32).toString('hex'))
    const body=stopped.parse({spent:hash(first),pid,at:Date.now()})
    write(join(dir,'stop'),JSON.stringify(signed(dir,body)))
    verifiedStop(p)
    move(p,'review-pending','review-interrupted')
    return pid
  }
  return {...actions(false),interrupt,recovery:actions(true)}
}
