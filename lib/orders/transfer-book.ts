import { z } from 'zod'
import { billingEvent, BillingHold, type BillingEvent } from './billing-reservation'

const digest = z.string().regex(/^[0-9a-f]{64}$/)
// Persist only scope digests and a locally assigned acknowledgment. The
// supplier's actual job identifier never appears in the transfer journal.
const assignment = z.object({
  type:z.literal('assignment'), action:z.enum(['accept','cancel']),
  transfer:digest, binding:digest, draft:digest,
}).strict()
const routed = z.object({
  type:z.literal('routed'), binding:digest, event:billingEvent, receipt:z.string().uuid().nullable(),
}).strict()
export const transferEvent = z.union([assignment,routed])
type Assignment = z.infer<typeof assignment>
type Event = z.infer<typeof transferEvent>
type RecordState = {
  binding:string; scope:string; claim:string|null; draft:string
  started:boolean; cancelled:boolean; accepted:boolean
  receipt:string|null; completedAt:number|null
}

function check(value:unknown):asserts value {
  if (!value) throw new BillingHold('Hold transfer for review.')
}

// Replay through the same checkpoint stream as ordinary billing. A competing
// writer must win the next exclusive slot to change either side of this fence.
export class TransferBook {
  private readonly transfers = new Map<string,RecordState>()
  private readonly drafts = new Set<string>()
  private readonly claims = new Map<string,RecordState>()
  private readonly routedDrafts = new Map<string,RecordState>()

  find(transfer:string,binding:string,scope:string) {
    const row = this.transfers.get(transfer)
    if (!row) return null
    check(row.scope === scope && row.binding === binding)
    return {...row}
  }

  private assign(event:Assignment,scope:string) {
    const {transfer,binding,draft} = event
    const prior = this.transfers.get(transfer)
    if (prior) {
      check(prior.scope===scope && prior.binding===binding &&
        prior.draft===draft && event.action==='cancel' && !prior.cancelled && !prior.receipt)
      prior.cancelled = true
      return
    }
    check(!this.drafts.has(draft) && !this.routedDrafts.has(draft))
    const row = {
      binding,scope,claim:null,draft,started:false,accepted:event.action==='accept',
      cancelled:event.action==='cancel',receipt:null,completedAt:null,
    }
    this.transfers.set(transfer,row)
    this.routedDrafts.set(draft,row)
  }

  apply(input:Event | BillingEvent,scope:string,bill:(event:BillingEvent,scope:string)=>void) {
    if (input.type === 'assignment') return this.assign(input,scope)
    const wrapped = input.type==='routed' ? input : undefined
    const event = input.type==='routed' ? input.event : input
    const row = event.type==='reserve' ? this.routedDrafts.get(event.draft) : this.claims.get(event.binding)
    if (!row) {
      check(!wrapped)
      bill(event,scope)
      if (event.type==='reserve') this.drafts.add(event.draft)
      return
    }
    check(row.scope===scope && !row.receipt && row.accepted)
    // Staff can close an uncertain cost, never attest delivery or release the
    // cancelled assignment. Only the matching guarded workflow can finish it.
    if (event.type==='reconcile') {
      check(!wrapped && row.started)
      return bill(event,scope)
    }
    check(wrapped && wrapped.binding===row.binding && !!wrapped.receipt===(event.type==='finish'))
    if (event.type==='reserve') {
      check(!row.cancelled && !row.started && event.service==='cass' && !this.claims.has(event.binding))
    } else {
      check(row.started)
      if (row.cancelled) check(['uploaded','confirmed','saved','finish'].includes(event.type))
    }
    bill(event,scope)
    if (event.type==='reserve') {
      row.started = true
      row.claim = event.binding
      this.claims.set(event.binding,row)
      this.drafts.add(event.draft)
    }
    if (event.type==='finish') {
      row.receipt = wrapped.receipt
      row.completedAt = event.atMs
    }
  }
}
