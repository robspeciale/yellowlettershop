import { createHash, randomUUID } from 'node:crypto'
import type { OwnerDetails, PafView, StaffAction, StaffRow } from './contract'
import { confirmedOwner } from './fixtures'

export interface Scope {app:'yls'|'tessaras'; scope:string; supplier:string}
export interface Link extends Scope {
  ref:string; ownerRef:string; details: OwnerDetails|null; owner:string|null
  revoked:boolean; revision:number; created:number; reviewedCopy:string
}
export interface Cycle {
  phase:'ready'|'sending'|'pending'|'review'|'verified'|'revoked'
  actor:string|null; claimedUntil:number; sentAt:number|null; lastCheck:number|null
  verifiedAt:number|null; expiresAt:number|null; id:string|null; details:OwnerDetails|null
}
type Receipt = {key:string; fingerprint:string; ref:string}
export interface Registry {
  format:1; links:Link[]; cycles:Record<string,Cycle>; receipts:Receipt[]; issued:string[]
  changes:{at:number;actor:string;event:string;ref:string}[]
}
export function initial():Registry {
  return {format:1,links:[],cycles:{},receipts:[],issued:[],changes:[]}
}
export class PafError extends Error {
  constructor(readonly code:number, reason='hold'){super(reason)}
}
export function fail(code=409, reason?:string):never {throw new PafError(code,reason)}
export function digest(value:unknown) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex')
}
export const sameScope = (link:Scope,s:Scope)=>link.scope===s.scope && link.app===s.app && link.supplier===s.supplier
export const scoped = (s:Scope)=>[s.app,s.scope,s.supplier]
export const iso = (time:number|null)=>time===null ? null : new Date(time).toISOString()
export function audit(r:Registry,actor:string,event:string,ref:string,now:number) {
  r.changes.push({at:now,actor,event,ref})
}
export function openLink(r:Registry,s:Scope,ownerRef:string,details:OwnerDetails,now:number) {
  const active=r.links.find(l=>sameScope(l,s) && l.ownerRef===ownerRef && !l.revoked)
  if(active){
    if(active.reviewedCopy!==digest(details)) fail()
    return active
  }
  const link:Link={...s,ownerRef,ref:randomUUID(),details,reviewedCopy:digest(details),
    owner:null,created:now,revision:1,revoked:false}
  r.links.push(link)
  audit(r,s.app,'intake',link.ref,now)
  return link
}
export function newCycle(details:OwnerDetails):Cycle {
  return {phase:'ready',actor:null,claimedUntil:0,sentAt:null,lastCheck:null,verifiedAt:null,expiresAt:null,id:null,details}
}
export const leaseMs=5*60000
// The local clock places the simulated owner renewal and staff check at the same instant.
export const testValidityMs=365*86400000
export const testIntakeMs=7*86400000
export function linked(r:Registry,l:Link) {
  return l.owner && !l.revoked ? r.cycles[l.owner] : undefined
}
export function stateOf(r:Registry,l:Link,now:number):PafView['status'] {
  if(l.revoked) return 'revoked'
  const c=linked(r,l)
  if(!c) return 'needs_details'
  if(c.phase==='sending') return 'review'
  if(c.phase!=='verified') return c.phase
  if(!c.id || !c.verifiedAt || !c.expiresAt || c.verifiedAt>now || c.expiresAt<=c.verifiedAt) return 'review'
  return now>=c.expiresAt?'expired':'verified'
}
const messages:Record<PafView['status'],string>={
  needs_details:'Confirm the owner and the representative’s authority.',
  ready:'Prepare the reviewed copy in the simulation.',
  pending:'Wait for owner approval and check the original request.',
  verified:'Recheck authority before every move update.',
  review:'Reconcile the existing request before proceeding.',
  expired:'Review the owner before renewal.',
  revoked:'Access has ended. Keep move updates on hold.',
}
export function view(r:Registry,l:Link,now:number):PafView {
  const status=stateOf(r,l,now)
  const c=linked(r,l)
  return {ref:l.ref,revision:l.revision,status,nextAction:messages[status],
    verifiedAt:iso(c?.verifiedAt??null),expiresAt:iso(c?.expiresAt??null)}
}
export function actionsFor(r:Registry,l:Link,actor:string,now:number):StaffAction[] {
  if(l.revoked) return []
  const c=linked(r,l)
  if(!c) return l.details && now<l.created+testIntakeMs &&
    confirmedOwner(l.app,l.scope,l.supplier,l.ownerRef,l.details) ? ['link']:[]
  if(c.phase==='revoked') return []
  const actions:StaffAction[]=['withdraw']
  if(c.phase==='ready'){
    if(!c.actor || c.claimedUntil<=now) actions.unshift('claim')
    else if(c.actor===actor) actions.unshift('begin')
  }
  if(c.phase==='sending' && c.actor===actor && c.claimedUntil>now) actions.unshift('sent','uncertain')
  if(c.phase==='review' || (c.phase==='sending' && c.claimedUntil<=now)) actions.unshift('resolve')
  if(c.phase==='pending') actions.unshift('check','approve')
  const status=stateOf(r,l,now)
  if(status==='expired' || status==='verified') actions.unshift('renew')
  return actions
}
export function row(r:Registry,l:Link,actor:string,now:number):StaffRow {
  const c=linked(r,l)
  const {status,ref,revision,expiresAt,nextAction}=view(r,l,now)
  const actions=actionsFor(r,l,actor,now)
  let reason:string|null=null
  if(!l.owner && !l.revoked) reason=actions.includes('link')?'Review this fictional owner and scope.':'No verified directory match. Keep on hold.'
  if(c?.phase==='sending') reason='A send may have occurred. Never resend on timeout.'
  if(c?.phase==='review') reason='Check the original request before confirming its status.'
  return {ref,revision,status,expiresAt,nextAction,app:l.app,scope:l.scope,supplier:l.supplier,details:l.details??c?.details??null,
    assignee:c?.actor??null,sentAt:iso(c?.sentAt??null),lastCheck:iso(c?.lastCheck??null),actions,reason}
}
export function revoke(r:Registry,l:Link,now:number) {
  if(l.revoked)return
  l.revoked=true
  l.details=null
  l.revision++
  audit(r,l.app,'disconnected',l.ref,now)
}
export function prune(r:Registry,now:number) {
  for(const link of r.links){
    if(!link.owner && !link.revoked && now>=link.created+testIntakeMs) revoke(r,link,now)
  }
  for(const [owner,c] of Object.entries(r.cycles)){
    if(!r.links.some(l=>l.owner===owner && !l.revoked) && (c.id || c.details)){
      c.id=null
      c.details=null
      // Preserve a tombstone. A fresh intake must not recreate an uncertain send.
      c.phase=['sending','review','pending'].includes(c.phase)?'review':'revoked'
      c.verifiedAt=c.expiresAt=null
    }
  }
}
