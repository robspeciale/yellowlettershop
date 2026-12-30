import { randomBytes } from 'node:crypto'
import type { Command, StaffQueue } from './contract'
import { confirmedOwner } from './fixtures'
import {
  actionsFor, audit, fail, leaseMs, linked, newCycle, row, testValidityMs, type Registry,
} from './registry'

export function staffQueue(r:Registry,actor:string,now:number):StaffQueue {
  return {actor,paused:false,rows:r.links.map(l=>row(r,l,actor,now))}
}

export function staffEdit(r:Registry,actor:string,cmd:Command,now:number) {
  const l=r.links.find(item=>item.ref===cmd.ref) ?? fail(404)
  if(cmd.revision!==l.revision || !actionsFor(r,l,actor,now).includes(cmd.action)) fail()
  if(cmd.action==='link'){
    const details=l.details ?? fail()
    const owner=confirmedOwner(l.app,l.scope,l.supplier,l.ownerRef,details) ?? fail()
    // A matching directory record never grants access without this separate staff decision.
    const cycle=r.cycles[owner] ??= newCycle(details)
    if(cycle.phase==='revoked' || !cycle.details) fail()
    l.owner=owner
    l.details=null
    l.revision++
  } else {
    const c=linked(r,l) ?? fail()
    switch(cmd.action){
      case 'claim':
        c.actor=actor
        c.claimedUntil=now+leaseMs
        break
      case 'begin':
        // Persist before leaving the queue. No time-based retry after this transition.
        c.phase='sending'
        break
      case 'uncertain':
        c.phase='review'
        break
      case 'sent':
      case 'resolve':
        c.sentAt=now
        c.phase='pending'
        c.actor=actor
        break
      case 'check':
        c.lastCheck=now
        break
      case 'approve':
        if(c.sentAt===null || c.sentAt>now) fail()
        c.lastCheck=c.verifiedAt=now
        c.expiresAt=now+testValidityMs
        c.phase='verified'
        c.id??='SIM-'+randomBytes(8).toString('hex').toUpperCase()
        break
      case 'renew':
        // Keep the identifier private while every linked scope waits for fresh approval.
        Object.assign(c,{...newCycle(c.details??fail()),id:c.id??fail()})
        break
      case 'withdraw':
        c.phase='revoked'
        c.id=null
        c.details=null
        c.verifiedAt=c.expiresAt=null
        break
    }
    for(const sibling of r.links) if(!sibling.revoked && sibling.owner===l.owner) sibling.revision++
  }
  audit(r,actor,cmd.action,l.ref,now)
}
