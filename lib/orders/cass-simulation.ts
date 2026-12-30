import { randomUUID } from 'node:crypto'
import { ZodError } from 'zod'
import { BillingHold, billingClaim, selectedIds, transferEvent, type BillingEvent } from './billing-reservation'
import { readPafLedger } from './paf-ledger'
import { facts, type YlsPafJob } from './paf-simulation'

type Inputs = {
  ledger:string
  current:()=>YlsPafJob
  selected:()=>readonly string[]
  now?:()=>number
  assignment?:string
}
type Claim = ReturnType<typeof billingClaim>

function identity(job:YlsPafJob) {
  return [job.team,job.supplier,job.ownerRef]
}

/**
 * Ordinary CASS, fictional server-owned facts only. No PAF lookup, supplier client or payment adapter.
 * Successful claim methods allow exactly one simulated action. A false result always means stop.
 * Recording a receipt never calls the operation again, including after a restart.
 */
export class LocalCassSimulation {
  private readonly scope:string[]
  private readonly root:string
  private hold:'evidence'|'journal'|null = null

  get lastHold() {
    return this.hold
  }

  constructor(private readonly inputs:Inputs) {
    this.scope = identity(facts.parse(inputs.current()))
    this.root = inputs.ledger
  }

  private transition(build:(claim:Claim,selected:string[])=>BillingEvent) {
    this.hold = 'evidence'
    let event:BillingEvent
    try {
      const current = facts.parse(this.inputs.current())
      if (current.service!=='cass' || identity(current).some((value,i)=>value!==this.scope[i])) return false
      const selected = selectedIds(this.inputs.selected(),current.rows)
      const claim = billingClaim(current,selected,this.inputs.now?.() ?? Date.now())
      event = build(claim,selected)
    } catch (error) {
      if (error instanceof ZodError || error instanceof BillingHold) return false
      throw error
    }
    try {
      // Every writer reads a new checkpoint. An intervening append wins the exclusive slot.
      const ledger = readPafLedger(this.root,this.scope)
      ledger.append(this.inputs.assignment ? {
        type:'routed', binding:this.inputs.assignment, event,
        receipt:event.type==='finish' ? randomUUID() : null,
      } : event)
      this.hold = null
      return true
    } catch (error) {
      // A storage problem may have left a durable claim. Never expose local paths or retry a write.
      this.hold = error instanceof BillingHold ? 'evidence' : 'journal'
      return false
    }
  }

  // Claim and budget the only possible upload together, before any simulated side effect.
  start() {
    return this.transition(claim=>claim)
  }

  uploaded(guid:string) {
    return this.transition(claim=>transferEvent(claim,'uploaded',guid))
  }

  claimProcessing(guid:string) {
    return this.transition(claim=>transferEvent(claim,'requested',guid))
  }

  confirm(guid:string) {
    return this.transition(claim=>transferEvent(claim,'confirmed',guid))
  }

  claimDownload(guid:string) {
    return this.transition(claim=>transferEvent(claim,'downloading',guid))
  }

  // Record proof of the exact row set. A count alone cannot establish completion.
  save(guid:string,returned:readonly string[]) {
    return this.transition((claim,selected)=>{
      const received = selectedIds(returned,claim.rows)
      if (received.some((value,i)=>value!==selected[i])) throw new BillingHold('Unmatched result rows.')
      return transferEvent(claim,'saved',guid)
    })
  }

  finish(guid:string) {
    return this.transition(claim=>transferEvent(claim,'finish',guid))
  }

  // Staff-only simulation of verified expense evidence. This cannot approve a mailing.
  reconcile(cents:number,reason:'failed'|'cancelled'|'reviewed',guid?:string) {
    return this.transition(claim=>({
      type:'reconcile',binding:claim.binding,cents,reason,
      transfer:guid===undefined ? undefined : transferEvent(claim,'uploaded',guid).transfer,
    }))
  }
}
