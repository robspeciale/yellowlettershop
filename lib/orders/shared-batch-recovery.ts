// Disposable rehearsal only. These capabilities never come from a request or role string.
import { createHash, createHmac, randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'

export const firstReviewer=Symbol('independent batch reviewer')
export const secondReviewer=Symbol('second independent batch reviewer')
export const fingerprint=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
export const sign=(key:string,value:unknown)=>createHmac('sha256',key).update(JSON.stringify(value)).digest('hex')

export class WitnessHold extends Error {
  readonly code='BATCH_RESERVATION_REVIEW_REQUIRED'
  constructor(){super('Shared batch history requires staff review.')}
}

export class WitnessConflict extends Error {
  readonly code='BATCH_RESERVATION_CONFLICT'
  constructor(){super('The shared batch register changed. Refresh the queue.')}
}

export function check(ok:unknown):asserts ok {
  if(!ok) throw new WitnessHold()
}

type Reference={id:string;at:number}
type Observation=Reference & {incident:string;head:string;reviewer:string;signature:string}
type Approval=Reference & {evidence:string;reviewer:string;signature:string}
type Consumption={observation:Observation;approval:Approval;pid:number;at:number}
export type ReviewEvent={
  action:string;staff:string;at:string;reference:string
  // The dashboard receives only the redacted fields above.
  decision?:Consumption
}
export type Hold={
  incident:string;opened:number;spent?:Consumption;stopped?:{pid:number;at:number;decision:string}
}

function reference(raw:unknown,begin:number,now:number):Reference {
  const item=raw as Reference
  check(item && typeof item.id==='string' && /^[0-9a-f-]{36}$/.test(item.id) &&
    Number.isSafeInteger(item.at) && item.at>=begin && item.at<=now && now-item.at<300_000)
  return {id:item.id,at:item.at}
}

export function event(hold:Hold,action:string,staff:string,decision?:Consumption):ReviewEvent {
  return {at:new Date().toISOString(),reference:hold.incident,action,staff,...(decision && {decision})}
}

// The signed head covers both the accepted DB history and the current incident.
// A new rollback at the same position or a stopped reviewer changes that head.
export function review(hold:Hold,head:string,actor:unknown,key:string) {
  check(!hold.spent && actor===(hold.stopped?secondReviewer:firstReviewer))
  const reviewer=hold.stopped?'Reviewer 2':'Reviewer 1'
  const start=hold.stopped?.at??hold.opened
  function evidence(ref:Reference) {
    const body={...ref,incident:hold.incident,head,reviewer}
    return {...body,signature:sign(key,body)}
  }
  function approval(ref:Reference,observation:Observation) {
    const body={...ref,evidence:fingerprint(observation),reviewer}
    return {...body,signature:sign(key,body)}
  }
  function validate(raw:unknown,at:number) {
    const actual=evidence(reference(raw,start,at))
    check(isDeepStrictEqual(actual,raw))
    return actual
  }
  return {
    observe(){
      const at=Date.now()
      check(at>=start)
      return evidence({id:randomUUID(),at})
    },
    approve(raw:unknown){
      const at=Date.now()
      return approval({id:randomUUID(),at},validate(raw,at))
    },
    consume(raw:unknown,ticket:unknown):Consumption {
      const at=Date.now()
      const observation=validate(raw,at)
      const expected=approval(reference(ticket,observation.at,at),observation)
      check(isDeepStrictEqual(expected,ticket))
      return {observation,approval:expected,pid:process.pid,at}
    },
  }
}
