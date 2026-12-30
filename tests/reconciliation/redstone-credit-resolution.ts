// Local staff authority for an existing fictional Redstone credit. No posting operation.
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { fingerprint, ReviewConflict } from '@/lib/reconciliation/journal'
import { active, read, requireReview, seal, staffFiles } from './credit-resolution'

export const redstoneReviewer=Symbol('independent fictional Redstone reviewer')
export type Writer=(path:string,value:string)=>void
export type Context={dir:string;identity:string;intent:string}
export type ReviewStage='review-required'|'review-pending'|'interrupted'|'recovery-pending'
export type VerifyHold=(stage:ReviewStage)=>Context & {facts:unknown}
const stamp=z.number().int().safe().positive()
const digest=z.string().regex(/^[0-9a-f]{64}$/)
const hold=z.object({id:z.string().uuid(),identity:digest,intent:digest,openedAt:stamp}).strict()
const reference=z.object({id:z.string().uuid(),observedAt:stamp})
const ticket=z.object({
  request:z.string().uuid(),reviewer:z.literal('SIM-REDSTONE-REVIEWER-02'),
  action:z.literal('confirm-existing'),identity:digest,intent:digest,hold:z.string().uuid(),
  evidence:digest,issuedAt:stamp,
}).strict()
const approval=z.object({body:ticket,seal:digest}).strict()
const hash=(value:unknown)=>fingerprint(JSON.stringify(value))

// The supplier fixture is independent of the restored customer ledger.
export const redstoneStatement=Object.freeze({
  workspace:'SIM-YLS',supplier:'SIM-REDSTONE',currency:'USD',invoice:'SIM-I701',version:2,
  job:'SIM-J701',revision:2,segment:'SIM-P03',line:'other',credit:'SIM-C18',issued:'2027-03-03',
  cents:608,status:'applied',postingCount:1,originalCents:51284,netCents:50676,
  statement:'SIM-S701',postalReceipt:'SIM-R701',postageCents:41082,priorCreditCents:127,
})

export function reserve(dir:string,write:Writer,name:string,value:unknown) {
  try {write(join(dir,name),JSON.stringify(value))}
  catch (error) {
    if ((error as NodeJS.ErrnoException).code!=='EEXIST') throw error
    throw new ReviewConflict('Staff decision already reserved.')
  }
}

export function stored(dir:string,name:string) {
  try {return read(dir,name)}
  catch (error) {
    if (error instanceof SyntaxError) throw new ReviewConflict('Unreadable staff record.')
    throw error
  }
}

export function signed<T extends object>(dir:string,body:T) {
  return {body,seal:seal(dir,body)}
}

export function openRedstoneAuthority(dir:string,write:Writer) {
  mkdirSync(dir,{mode:0o700})
  write(join(dir,'key'),randomBytes(32).toString('hex'))
}

export function recordRedstoneHold({dir,identity,intent}:Context,write:Writer) {
  requireReview(staffFiles(dir)==='key')
  const incident=hold.parse({identity,intent,id:randomUUID(),openedAt:Date.now()})
  reserve(dir,write,'hold',signed(dir,incident))
}

function incident({dir,identity,intent}:Context) {
  const result=z.object({body:hold,seal:digest}).strict().safeParse(stored(dir,'hold'))
  requireReview(result.success)
  const {body}=result.data
  requireReview(body.identity===identity && body.intent===intent && result.data.seal===seal(dir,body))
  return body
}

function supplierEvidence(dir:string,caseId:string,id:string,observedAt:number) {
  const body={...redstoneStatement,hold:caseId,id,observedAt}
  return {...body,seal:seal(dir,body)}
}

function checkEvidence(context:Context,supplied:unknown,when:number) {
  const current=incident(context)
  const ref=reference.safeParse(supplied)
  requireReview(ref.success)
  const {id,observedAt}=ref.data
  const expected=supplierEvidence(context.dir,current.id,id,observedAt)
  requireReview(observedAt>=current.openedAt && active(observedAt,when) &&
    isDeepStrictEqual(supplied,expected))
  return {hold:current.id,evidence:hash(expected)}
}

function verifyIssued(context:Context,when:number) {
  const {dir,identity,intent}=context
  const saved=z.object({evidence:z.unknown(),approval}).strict().safeParse(stored(dir,'issued'))
  requireReview(saved.success)
  const {approval:decision,evidence}=saved.data
  const {body}=decision
  const binding=checkEvidence(context,evidence,body.issuedAt)
  requireReview(active(body.issuedAt,when) && decision.seal===seal(dir,body) &&
    body.identity===identity && body.intent===intent && body.hold===binding.hold &&
    body.evidence===binding.evidence)
  checkEvidence(context,evidence,when)
  return {decision,evidence}
}

// Recheck the retained decision at the time it was used, not the time of a later replay.
export function verifyRedstoneSpend(context:Context) {
  const {dir}=context
  const spent=z.object({body:z.object({approval:digest,pid:z.number().int().positive(),at:stamp}).strict(),seal:digest}).strict()
    .safeParse(stored(dir,'spent'))
  requireReview(spent.success)
  const {body}=spent.data
  const {decision,evidence}=verifyIssued(context,body.at)
  requireReview(body.approval===hash(decision) && spent.data.seal===seal(dir,body))
  return {spent:hash(spent.data),pid:body.pid,at:body.at,request:decision.body.request,
    evidence:reference.parse(evidence).id}
}

export function verifyRedstoneConfirmation(context:Context) {
  const {dir}=context
  requireReview(staffFiles(dir)==='confirmed|hold|issued|key|spent' && staffFiles(dir+'.second')==='key')
  const {spent}=verifyRedstoneSpend(context)
  requireReview(isDeepStrictEqual(stored(dir,'confirmed'),signed(dir,{spent,action:'confirmed-existing'})))
}

export function redstoneDecision(verifyHold:VerifyHold,write:Writer,move:{begin:()=>void;finish:()=>void}) {
  function authorize(session:unknown,stage:'review-required'|'review-pending'='review-required') {
    requireReview(process.env.NODE_ENV==='test' && session===redstoneReviewer)
    const context=verifyHold(stage)
    requireReview(staffFiles(context.dir+'.second')==='key' && isDeepStrictEqual(context.facts,redstoneStatement))
    return context
  }

  function evidence(session:unknown) {
    const context=authorize(session)
    requireReview(staffFiles(context.dir)==='hold|key')
    const current=incident(context)
    const now=Date.now()
    requireReview(now>=current.openedAt)
    return supplierEvidence(context.dir,current.id,randomUUID(),now)
  }

  function issue(session:unknown,supplied:unknown) {
    const context=authorize(session)
    const {dir,identity,intent}=context
    requireReview(staffFiles(dir)==='hold|key')
    const issuedAt=Date.now()
    const binding=checkEvidence(context,supplied,issuedAt)
    const decision=signed(dir,ticket.parse({
      request:randomUUID(),reviewer:'SIM-REDSTONE-REVIEWER-02',action:'confirm-existing',
      identity,intent,...binding,issuedAt,
    }))
    reserve(dir,write,'issued',{approval:decision,evidence:supplied})
    return decision
  }

  function confirm(session:unknown,supplied:unknown,value:unknown,afterSpend?:()=>never) {
    const context=authorize(session)
    const {dir}=context
    requireReview(staffFiles(dir)==='hold|issued|key')
    const at=Date.now()
    const {decision,evidence}=verifyIssued(context,at)
    requireReview(isDeepStrictEqual(supplied,evidence) && isDeepStrictEqual(value,decision))
    // Retain consumption independently if the staff folder rolls back mid-decision.
    move.begin()
    const spent=signed(dir,{approval:hash(decision),pid:process.pid,at})
    reserve(dir,write,'spent',spent)
    if (afterSpend) return afterSpend()
    reserve(dir,write,'confirmed',signed(dir,{spent:hash(spent),action:'confirmed-existing'}))
    verifyRedstoneConfirmation(authorize(session,'review-pending'))
    move.finish()
    return 'confirmed-existing' as const
  }
  return {evidence,issue,confirm}
}
