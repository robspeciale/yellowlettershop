// Local simulation for one already reconciled combined mailing. No provider adapters.
import { randomBytes } from 'node:crypto'
import { closeSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { fingerprint, ReviewConflict } from '@/lib/reconciliation/journal'
import { customerView, reviewCombined } from './combined-invoice'
import { approvedRun, reviewer, supplierPacket } from './combined-invoice.fixture'
import { type ReviewStage, openRedstoneAuthority, recordRedstoneHold, redstoneDecision, verifyRedstoneConfirmation } from './redstone-credit-resolution'
import { redstoneRecovery, verifyRedstoneRecovery } from './redstone-credit-recovery'

export const redstoneRoot=()=>join(resolve(tmpdir()),'yls-redstone-'+randomBytes(12).toString('hex'))

// This is a separate memo, not a replacement invoice or a change to accepted postage.
export function lateMemo():Memo {
  return {
    workspace:'SIM-YLS',supplier:'SIM-REDSTONE',currency:'USD',id:'SIM-C18',
    job:'SIM-J701',revision:2,invoice:'SIM-I701',version:2,segment:'SIM-P03',
    line:'other',issued:'2027-03-03',cents:608,
  }
}

type Staff=typeof reviewer
type Event={kind:'invoice'|'credit';evidence:unknown}|{kind:'read'}
const ref=z.string().regex(/^SIM-[A-Z0-9-]{1,48}$/)
const memo=z.object({
  workspace:ref,supplier:z.literal('SIM-REDSTONE'),currency:z.literal('USD'),id:ref,
  job:ref,revision:z.number().int().positive(),invoice:ref,version:z.number().int().positive(),
  segment:ref,line:z.literal('other'),issued:z.string().date(),cents:z.number().int().positive().safe(),
}).strict()
type Memo=z.infer<typeof memo>
type Settlement=ReturnType<typeof settlement>

function check(ok:unknown):asserts ok {
  if (!ok) throw new ReviewConflict('Hold the fictional supplier adjustment for staff review.')
}

export class RedstoneCreditReviewRequired extends ReviewConflict {
  readonly code='REDSTONE_CREDIT_REVIEW_REQUIRED'
  constructor() {
    super('Hold the Redstone credit until staff reconcile the original acceptance.')
  }
}

export function acceptancePath(root:string) {
  check(process.env.NODE_ENV==='test' && root===resolve(root) && dirname(root)===resolve(tmpdir()) &&
    /^yls-redstone-[a-f0-9]{24}$/.test(basename(root)))
  return join(dirname(root),'yls-redstone-acceptance-'+fingerprint(root).slice(0,24))
}

export const checkpointPath=(root:string)=>acceptancePath(root)+'.checkpoint'
export const staffPath=(root:string)=>acceptancePath(root)+'.staff'

function authorize(staff:Staff,root:string) {
  check(staff?.verified===true && ['admin','super_admin'].includes(staff.role) && staff.workspace==='SIM-YLS')
  acceptancePath(root)
}

function settlement(staff:Staff,packet:ReturnType<typeof supplierPacket>) {
  const run=approvedRun()
  const report=reviewCombined(staff,packet,run)
  check(report.status==='matched')
  const charges=run.bookings.map(({order})=>{
    const view=customerView({verified:true,tenant:order.tenant,customer:order.customer},order.id)
    const allocation=report.rows.find(r=>r.id===order.id)
    check(view && view.status==='mailed' && allocation && view.agreedCents===allocation.revenueCents)
    return view
  })
  const invoice=packet.documents.find(d=>d.kind==='invoice')
  check(invoice && packet.documents.length===3 && report.repeatedCredits===0)
  return {charges,invoice,report}
}

function validateMemo(input:unknown,base:Settlement) {
  const parsed=memo.safeParse(input)
  check(parsed.success)
  const note=parsed.data
  const {invoice,report}=base
  const run=approvedRun()
  const owner=run.bookings.find(b=>b.segment===note.segment)
  const row=report.rows.find(r=>r.id===owner?.order.id)
  check(note.workspace===invoice.tenant && note.job===invoice.job && note.revision===invoice.revision &&
    note.invoice===invoice.id && note.version===invoice.version && note.issued>invoice.mailDate &&
    note.id==='SIM-C18' && note.id!==run.dispute.creditId && note.segment===run.direct.segment &&
    note.cents===invoice.otherCents && note.cents===run.direct.cents && row?.otherCents===note.cents)
  return note
}

function exclusive(path:string,contents:string) {
  const fd=openSync(path,'wx',0o600)
  try {writeFileSync(fd,contents);fsyncSync(fd)} finally {closeSync(fd)}
}

function read(path:string) {
  const file=lstatSync(path,{throwIfNoEntry:false})
  check(file?.isFile() && file.nlink===1 && file.size>0 && file.size<=32768)
  return readFileSync(path,'utf8')
}

// Write the claim first. Missing, partial or mismatched files cannot be treated
// as an empty credit slot. The slot belongs to the charge, not the memo ID.
type FileName='original'|'other'|'accepted'
function save(root:string,name:FileName,value:unknown) {
  const body=JSON.stringify(value)
  exclusive(join(root,name+'.claim'),fingerprint(JSON.stringify([root,name,body])))
  exclusive(join(root,name+'.json'),body)
}

function load(root:string,name:FileName) {
  const body=read(join(root,name+'.json'))
  check(read(join(root,name+'.claim'))===fingerprint(JSON.stringify([root,name,body])))
  try {return JSON.parse(body) as unknown}
  catch (error) {
    if (error instanceof SyntaxError) throw new ReviewConflict('Unreadable fictional evidence.')
    throw error
  }
}

function files(dir:string) {
  return lstatSync(dir,{throwIfNoEntry:false})?.isDirectory() ? readdirSync(dir).sort().join('|') : null
}

function permissionMatches(path:string,identity:string) {
  const marker=lstatSync(path,{throwIfNoEntry:false})
  return marker?.isFile() && marker.nlink===1 && marker.size===identity.length &&
    readFileSync(path,'utf8')===identity
}

function movePermission(from:string,to:string) {
  try { renameSync(from,to) }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code==='ENOENT') throw new RedstoneCreditReviewRequired()
    throw error
  }
}

// The checkpoint is outside both backups. Only the original settlement can
// create the permission. Neither a replay nor a restored receipt can reset it.
function acceptance(root:string,anchor:string) {
  const dir=acceptancePath(root)
  const guard=checkpointPath(root)
  const staff=staffPath(root)
  const identity=fingerprint(JSON.stringify(['redstone-v1',root,anchor,'other']))
  const ready=join(dir,'ready')
  const used=join(dir,'consumed')
  const unused=join(guard,'unused')
  const pending=join(guard,'pending')
  const intent=join(guard,'intent')
  const posted=join(guard,'posted')
  const held=join(guard,'review-required')
  const second=staff+'.second'
  const context=()=>({dir:staff,identity,intent:read(intent)})
  const receipt=(note:Memo)=>({identity,anchor,memo:note})
  const digest=(note:Memo)=>fingerprint(JSON.stringify(receipt(note)))
  function open() {
    openRedstoneAuthority(staff,exclusive)
    openRedstoneAuthority(second,exclusive)
    mkdirSync(guard,{mode:0o700})
    exclusive(unused,identity)
    mkdirSync(dir,{mode:0o700})
    exclusive(ready,identity)
  }
  function verifyReceipt(base:Settlement) {
    check(files(dir)==='accepted.claim|accepted.json|consumed' && read(used)===identity)
    const entry=load(dir,'accepted')
    check(entry && typeof entry==='object' && 'memo' in entry)
    const note=validateMemo(entry.memo,base)
    check(isDeepStrictEqual(entry,receipt(note)) && read(intent)===digest(note))
    return note
  }
  function accepted(base:Settlement) {
    const state=files(guard)
    if ((state==='unused' || state==='intent|posted') && (files(staff)!=='key' || files(second)!=='key')) {
      throw new RedstoneCreditReviewRequired()
    }
    if (state==='unused') {
      if (permissionMatches(unused,identity) && files(dir)==='ready' && permissionMatches(ready,identity)) return null
      throw new RedstoneCreditReviewRequired()
    }
    const recovered=state==='intent|recovered'
    const reviewed=recovered || state==='intent|resolved'
    const marker=reviewed?join(guard,recovered?'recovered':'resolved'):posted
    if ((!reviewed && state!=='intent|posted') || !permissionMatches(marker,identity)) {
      throw new RedstoneCreditReviewRequired()
    }
    try {
      const note=verifyReceipt(base)
      if (reviewed) {
        verifyLocal(root,anchor,note)
        if (recovered) verifyRedstoneRecovery(context())
        else verifyRedstoneConfirmation(context())
      }
      return note
    }
    catch (error) {
      if (!(error instanceof ReviewConflict)) throw error
      if (reviewed) movePermission(marker,join(guard,'review-again'))
      else {
        movePermission(posted,held)
        // A damaged intent is still a hold, but cannot start an approvable case.
        if (permissionMatches(intent,digest(lateMemo()))) recordRedstoneHold(context(),exclusive)
      }
      throw new RedstoneCreditReviewRequired()
    }
  }
  function accept(note:Memo,base:Settlement) {
    // Consume the checkpoint first. A crash at any intermediate stage blocks a retry.
    movePermission(unused,pending)
    check(read(pending)===identity)
    exclusive(intent,digest(note))
    movePermission(ready,used)
    check(read(used)===identity)
    save(dir,'accepted',receipt(note))
    verifyReceipt(base)
    movePermission(pending,posted)
  }
  function heldCredit(base:Settlement,name:ReviewStage) {
    check(files(guard)==='intent|'+name && permissionMatches(join(guard,name),identity))
    const note=verifyReceipt(base)
    verifyLocal(root,anchor,note)
    const {id,...credit}=note
    const balance=balances(base,note)
    const run=approvedRun()
    return {...context(),facts:{
      ...credit,credit:id,status:'applied',postingCount:balance.lateCount,
      originalCents:balance.originalCents,netCents:balance.costCents,statement:run.statementId,
      postalReceipt:run.receiptId,postageCents:balance.postageCents,priorCreditCents:balance.originalCreditCents,
    }}
  }
  return {open,accepted,accept,heldCredit}
}

function balances(base:Settlement,credit:Memo|null) {
  const {report,charges}=base
  const owner=approvedRun().bookings.find(b=>b.segment===credit?.segment)
  const rows=report.rows.map(r=>{
    const lateCreditCents=credit && r.id===owner?.order.id ? credit.cents : 0
    return {...r,lateCreditCents,costCents:r.costCents-lateCreditCents,
      contributionCents:r.contributionCents+lateCreditCents}
  })
  const lateCents=credit?.cents??0
  const costCents=report.netCents-lateCents
  const contributionCents=report.revenueCents-costCents
  const postageCents=rows.reduce((n,r)=>n+r.postageCents-r.creditCents,0)
  check(rows.reduce((n,r)=>n+r.lateCreditCents,0)===lateCents &&
    rows.reduce((n,r)=>n+r.costCents,0)===costCents &&
    rows.reduce((n,r)=>n+r.contributionCents,0)===contributionCents &&
    charges.reduce((n,c)=>n+c.agreedCents,0)===report.revenueCents)
  return {charges,rows,originalCents:report.netCents,originalCreditCents:report.creditCents,
    lateCents,lateCount:credit?1:0,costCents,contributionCents,postageCents,revenueCents:report.revenueCents}
}

export function settleOriginal(root:string,staff:Staff) {
  authorize(staff,root)
  const packet=supplierPacket()
  const base=settlement(staff,packet)
  // Creation is deliberately separate from restart. A retry cannot initialize over a prior close.
  const original={packet,charges:base.charges}
  const register=acceptance(root,fingerprint(JSON.stringify(original)))
  if (!lstatSync(root,{throwIfNoEntry:false})) {
    check(!lstatSync(acceptancePath(root),{throwIfNoEntry:false}))
    if (lstatSync(checkpointPath(root),{throwIfNoEntry:false}) ||
      lstatSync(staffPath(root),{throwIfNoEntry:false}) ||
      lstatSync(staffPath(root)+'.second',{throwIfNoEntry:false})) throw new RedstoneCreditReviewRequired()
  }
  mkdirSync(root,{mode:0o700})
  register.open()
  save(root,'original',original)
  return reviewAfterClose(root,staff,{kind:'read'})
}

function loadCase(root:string,staff:Staff) {
  authorize(staff,root)
  try {return readSettlement(root,staff)}
  catch (error) {
    const guard=checkpointPath(root)
    const state=files(guard)
    if (!(error instanceof ReviewConflict) || (state!=='intent|resolved' && state!=='intent|recovered')) throw error
    movePermission(join(guard,state==='intent|resolved'?'resolved':'recovered'),join(guard,'review-again'))
    throw new RedstoneCreditReviewRequired()
  }
}

function readSettlement(root:string,staff:Staff) {
  check(lstatSync(root,{throwIfNoEntry:false})?.isDirectory())
  const names=readdirSync(root).sort().join('|')
  const original='original.claim|original.json'
  check(names===original || names===original+'|other.claim|other.json')
  const saved=load(root,'original')
  check(saved && typeof saved==='object' && 'packet' in saved && 'charges' in saved)
  const packet=saved.packet
  check(isDeepStrictEqual(packet,supplierPacket()))
  const base=settlement(staff,packet as ReturnType<typeof supplierPacket>)
  check(isDeepStrictEqual(saved.charges,base.charges))
  const anchor=fingerprint(JSON.stringify(saved))
  return {base,anchor,hasCredit:names!==original}
}

function verifyLocal(root:string,anchor:string,credit:Memo|null) {
  const stored=load(root,'other')
  check(credit && isDeepStrictEqual(stored,{anchor,memo:credit}))
}

export function reviewRedstoneHold(root:string) {
  const guard=checkpointPath(root)
  function verify(stage:ReviewStage) {
    const {anchor,base,hasCredit}=loadCase(root,reviewer)
    check(hasCredit)
    return acceptance(root,anchor).heldCredit(base,stage)
  }
  const move=(from:string,to:string)=>movePermission(join(guard,from),join(guard,to))
  return {
    ...redstoneDecision(verify,exclusive,{
      begin:()=>move('review-required','review-pending'),
      finish:()=>move('review-pending','resolved'),
    }),
    recovery:redstoneRecovery(root,verify,exclusive,{
      stop:()=>move('review-pending','interrupted'),
      begin:()=>move('interrupted','recovery-pending'),
      finish:()=>move('recovery-pending','recovered'),
    }),
  }
}

type Outcome={action:'recorded'|'read'|'replay';balance:ReturnType<typeof balances>}
export function reviewAfterClose(root:string,staff:Staff,event:Event):Outcome {
  const {base,anchor,hasCredit}=loadCase(root,staff)
  const register=acceptance(root,anchor)
  const credit=register.accepted(base)
  if (hasCredit) verifyLocal(root,anchor,credit)
  if (event.kind==='credit') {
    const note=validateMemo(event.evidence,base)
    if (!credit) {
      register.accept(note,base)
      check(isDeepStrictEqual(register.accepted(base),note))
      save(root,'other',{anchor,memo:note})
      const result=reviewAfterClose(root,staff,{kind:'read'})
      check(result.balance.lateCount===1)
      return {action:'recorded' as const,balance:result.balance}
    }
    // A restored app reads its adjusted balance from acceptance. Replaying
    // either document must not recreate a lost posting or spend permission again.
    check(isDeepStrictEqual(note,credit))
  } else if (event.kind==='invoice') {
    // Never reinitialize from an incoming invoice or reapply its embedded postage credit.
    check(isDeepStrictEqual(event.evidence,base.invoice))
  } else check(event.kind==='read')
  return {action:event.kind==='read'?'read':'replay',balance:balances(base,credit)}
}

// A direct invoice or memo can be the first event in a restarted process.
export function exerciseRedstone(root:string,stage:'redstone-close'|'redstone-replay'|'redstone-read'|'redstone-deliver'|'redstone-invoice') {
  const review=(event:Event)=>reviewAfterClose(root,reviewer,event)
  if (stage==='redstone-deliver') return [review({kind:'credit',evidence:lateMemo()})]
  if (stage==='redstone-close') {
    const original=settleOriginal(root,reviewer)
    const adjusted=review({kind:'credit',evidence:lateMemo()})
    return [original,adjusted]
  }
  const invoice=supplierPacket().documents.find(d=>d.kind==='invoice')
  if (stage==='redstone-invoice') return [review({kind:'invoice',evidence:invoice})]
  const cold=review({kind:'read'})
  if (stage==='redstone-read') return [cold]
  const repeated=review({kind:'invoice',evidence:invoice})
  const memo=review({kind:'credit',evidence:lateMemo()})
  const again=review({kind:'credit',evidence:lateMemo()})
  return [cold,repeated,memo,again]
}
