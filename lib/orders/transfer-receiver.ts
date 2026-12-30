import { createPublicKey, type KeyObject } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { LocalMailingValidation, transferSnapshot, type MailingSnapshot } from './mailing-validation'
import { readPafLedger } from './paf-ledger'
import { verifyStatement } from './validation-statement'
import { billingClaim } from './billing-reservation'
import { assignmentDigest, type DelayedReceipt } from './transfer-receipt'
import {
  digestOf, expectedTransfer, readRequest, requireTransfer, responseFor, type TransferContext,
} from './transfer-wire'

type Inputs = {
  ledger:string; current:()=>MailingSnapshot; now:()=>number
  publicKey:KeyObject; signingKey:KeyObject; context:TransferContext
  delayed?:{ receipt:DelayedReceipt; inspect:()=>string|undefined }
}

const fingerprint = (key:KeyObject) => key.export({format:'der',type:'spki'}).toString('base64')
const transferId = (ref:string) => digestOf(['yls-local-transfer-v1',ref])
export const progressStep = z.enum(['start','uploaded','processing','confirm','download','save','finish'])
type Step = z.infer<typeof progressStep>

export class LocalTransferReceiver {
  private readonly expected:TransferContext
  private readonly peer:string
  private readonly account:string
  private readonly sender:string
  private readonly selection:string
  private readonly delayed:Inputs['delayed']
  private available=true

  constructor(private readonly input:Inputs) {
    requireTransfer(process.env.NODE_ENV==='test' && input.publicKey.type==='public' &&
      input.publicKey.asymmetricKeyType==='ed25519' && input.signingKey.type==='private' &&
      input.signingKey.asymmetricKeyType==='ed25519')
    this.expected = expectedTransfer.parse(input.context)
    this.peer = fingerprint(input.publicKey)
    this.sender = fingerprint(createPublicKey(input.signingKey))
    requireTransfer(this.peer!==this.sender)
    const {job} = input.current()
    this.account = job.supplier
    this.selection = job.selection
    this.delayed=input.delayed
    if (this.delayed) this.completed()
    else this.canAdvance()
  }

  private authority(historical:boolean) {
    const current = transferSnapshot(this.input.current(),this.input.now(),historical)
    requireTransfer(current && current.job.supplier===this.account && current.job.selection===this.selection &&
      this.peer===fingerprint(this.input.publicKey) && this.sender===fingerprint(createPublicKey(this.input.signingKey)))
    const {job,rows,link,mailAt} = current
    const {team,ownerRef:owner,draft,revision} = job
    const selection = rows.map(row=>({ref:row.ref,revision:row.revision}))
      .sort((a,b)=>a.ref<b.ref ? -1 : a.ref>b.ref ? 1 : 0)
    requireTransfer(isDeepStrictEqual({link,team,owner,draft,revision,mailAt,selection,fresh:this.expected.fresh},this.expected))
    return current
  }

  private identity(transfer:string) {
    return {
      transfer:transferId(transfer),
      binding:digestOf([transfer,this.expected,this.selection,this.account,this.peer,this.sender]),
      draft:digestOf([this.expected.team,this.expected.draft.toLowerCase()]),
    }
  }

  private journal() {
    const {team,owner} = this.expected
    return readPafLedger(this.input.ledger,[team,this.account,owner])
  }

  private canAdvance() {
    requireTransfer(!this.delayed && process.env.MACHINE_RECEIPT_KEY===undefined &&
      process.env.MACHINE_RECEIPT_PROOF===undefined)
  }

  // A delayed receipt proves the original posting. Check the actual routed
  // row and its billing claim, not just the presence of a settlement.
  private completed() {
    requireTransfer(this.delayed && this.available)
    this.available=false
    const {inspect,receipt}=this.delayed
    const id=inspect()
    requireTransfer(id && assignmentDigest(id,this.expected)===receipt.assignment)
    const {job,approvedFresh}=this.authority(true)
    const key=this.identity(id)
    const book=this.journal()
    const row=book.transfer(key.transfer,key.binding)
    const {fresh}=this.expected
    requireTransfer(row?.accepted && row.started && row.receipt && row.completedAt &&
      row.completedAt<=receipt.observed && digestOf([row.receipt,row.completedAt])===receipt.result &&
      isDeepStrictEqual(approvedFresh.slice().sort(),fresh) &&
      row.claim===billingClaim({...job,rows:fresh.length},fresh,row.completedAt).binding)
    const billed=book.billing.summary()
    requireTransfer(billed.reservations===1 && billed.attempts===1 && billed.processingClaims===1 &&
      billed.downloadClaims===1 && billed.settlements===1 && !billed.unresolved &&
      billed.spentCents===job.costCents && !billed.feeCents && !billed.creditCents && inspect()===id)
    this.available=true
    return {id,receipt:row.receipt,completedAt:row.completedAt}
  }

  // Recovery looks up the original assignment only. Neither polling nor
  // repeated offer delivery can enter the separately approved start path.
  exchange(raw:unknown) {
    const request = readRequest(raw,this.input.publicKey,this.expected,this.input.now())
    const {transfer,op,nonce,statement} = request
    if (this.delayed) {
      requireTransfer(op==='status')
      const {id,receipt,completedAt}=this.completed()
      requireTransfer(id===transfer)
      return responseFor(request,{sequence:3,state:'completed',receipt,completedAt},this.input.signingKey,this.input.now())
    }
    this.canAdvance()
    const current = this.authority(op!=='offer')
    if (op==='offer') {
      const {link,team,owner,draft,revision,mailAt,selection,fresh} = this.expected
      const covered = verifyStatement(statement,this.input.publicKey,{
        link,team,owner,draft,revision,mailAt,challenge:nonce,
        rows:current.rows.map(row=>({ref:row.ref,revision:row.revision,zip4:row.zip.length===10})),
      },this.input.now())
      requireTransfer(covered && isDeepStrictEqual(selection.map(r=>r.ref).filter(ref=>!covered.has(ref)),fresh))
    }
    const key = this.identity(transfer)
    const book = this.journal()
    let row = book.transfer(key.transfer,key.binding)
    if ((!row && op==='offer') || (op==='cancel' && !row?.cancelled && !row?.receipt)) {
      requireTransfer(isDeepStrictEqual(current,this.authority(op!=='offer')))
      book.append({type:'assignment',action:op==='offer'?'accept':'cancel',...key})
      row = this.journal().transfer(key.transfer,key.binding)
    }
    requireTransfer(row && isDeepStrictEqual(current,this.authority(op!=='offer')))
    const {receipt,completedAt,started,cancelled,accepted} = row
    const verdict = receipt ? 'completed' : started ? 'uncertain' : cancelled ? 'cancelled' : 'accepted'
    return responseFor(request,{
      sequence:receipt?3:started || (cancelled && accepted)?2:1,
      state:verdict,receipt,completedAt,
    },this.input.signingKey,this.input.now())
  }

  // A separate trusted fixture explicitly approves and simulates the job.
  // The callback is single use. The receiver cannot initiate spending on
  // receipt of an envelope and no caller can supply a precomputed result.
  prepare(transfer:string) {
    this.canAdvance()
    const key = this.identity(transfer)
    let reply:unknown
    const job = new LocalMailingValidation({
      current:()=>this.authority(false),ledger:this.input.ledger,now:this.input.now,
      assignment:key.binding,partner:{key:this.input.publicKey,statement:()=>reply},
    })
    const challenge = job.prepareChallenge()
    let used = false
    const advance = (step:Step,statement:unknown,guid:string,received:readonly string[])=>{
      this.canAdvance()
      if (used) return false
      used = true
      const row = this.journal().transfer(key.transfer,key.binding)
      if (!row?.accepted || row.receipt || (row.cancelled && !row.started)) return false
      const current = this.authority(false)
      if (!isDeepStrictEqual(current.approvedFresh.slice().sort(),this.expected.fresh)) return false
      reply = statement
      switch (progressStep.parse(step)) {
        case 'start': return job.start().outcome==='fresh'
        case 'uploaded': return job.uploaded(guid)
        case 'processing': return job.claimProcessing(guid)
        case 'confirm': return job.confirm(guid)
        case 'download': return job.claimDownload(guid)
        case 'save': return job.save(guid,received)
        case 'finish': return job.finish(guid)
      }
    }
    return {challenge,advance}
  }
}
