// A local credit note corrects one statement line. It is never a customer billing event.
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { ReviewConflict } from '@/lib/reconciliation/journal'
import { reconcile } from './month-end-review'
import { compareRollover, decemberClose, januarySource, januaryStatement, replayForCredit } from './rollover-review'
import { store } from './rollover-store'
import { creditRegister } from './credit-register'
import december from './month-end.json'
import sample from './supplier-credit.json'

const creditNote = z.object({
  credit:z.literal('SIM-CN-001'),
  account:z.string(), currency:z.string(), statement:z.string(), receipt:z.string(),
  claim:z.string(), cents:z.number().int().safe().negative(), reason:z.literal('duplicate'),
}).strict()

function check(ok:unknown):asserts ok {
  if (!ok) throw new ReviewConflict()
}

function original(value:unknown) {
  const source = z.record(z.unknown()).parse(value)
  delete source.expected
  return source
}

function decision(previous:unknown,current:unknown,credit:unknown) {
  check(process.env.NODE_ENV==='test')
  const note = creditNote.parse(credit)
  const {correction,...source} = original(previous)
  check(correction!==undefined)
  const close = decemberClose()
  check(reconcile(source,correction).revision===close.revision)

  const next = januaryStatement.parse(original(current))
  const {summary,added} = compareRollover(close,next)
  const byReceipt = (a:{receipt:string},b:{receipt:string})=>a.receipt.localeCompare(b.receipt)
  next.lines.sort(byReceipt)
  next.claims.tessaras.sort(byReceipt)
  // These are the specific exports approved for this rehearsal. A balanced replacement
  // export or a retained December hold alone cannot establish who claimed January's line.
  check(isDeepStrictEqual(next,januarySource()))
  check(note.account===next.account && note.currency===next.currency && note.statement===next.statement)
  const line = next.lines.find(row=>row.receipt===note.receipt)
  const claimant = next.claims.tessaras.find(row=>row.id===note.claim)
  const owner = close.entries.find(row=>row.receipt===note.receipt)
  check(line && claimant && owner && claimant.receipt===line.receipt && claimant.cents===line.cents &&
    note.claim===close.correction.withdraw && owner.id===close.correction.confirm &&
    owner.cents===line.cents && summary.blocked.includes(note.claim) &&
    !added.some(row=>row.receipt===line.receipt) &&
    -note.cents===line.cents && line.cents===summary.duplicateCents)
  const netStatementCents = next.totalCents+note.cents
  const expenseDeltaCents = netStatementCents-added.reduce((sum,row)=>sum+row.cents,0)
  check(expenseDeltaCents===0)
  const {blocked,uniqueReceipts,cumulativeCents,cumulativeYlsCents,cumulativeTessarasCents} = summary
  return {note,summary:{
    credit:note.credit,statement:note.statement,receipt:note.receipt,creditedCents:-note.cents,
    netStatementCents,expenseDeltaCents,customerDeltaCents:0,
    blocked,uniqueReceipts,cumulativeCents,cumulativeYlsCents,cumulativeTessarasCents,
  }}
}

export function compareSupplierCredit(previous:unknown,current:unknown,credit:unknown) {
  return decision(previous,current,credit).summary
}

function recover(root:string) {
  const state = replayForCredit(root)
  check(state.stage==='replay' && state.billing && state.decision && state.posted?.length===0)
  const {feeCents,creditCents,settlements} = state.billing
  check(settlements===0)
  return {...state,customerCents:feeCents-creditCents}
}

function reconstruct(root:string,credit:unknown) {
  const before = recover(root)
  const {note,summary} = decision(december,januarySource(),credit)
  const record = {anchor:before.anchor,january:before.decision,note,summary}
  return {before,record}
}

export type CreditRecord = ReturnType<typeof reconstruct>['record']

export function reviewCreditHold(root:string) {
  function current() {
    const {record} = reconstruct(root,sample)
    return creditRegister(root,record.anchor).review(record)
  }
  return {
    issue:(session:unknown,evidence:unknown)=>current().issue(session,evidence),
    confirm:(session:unknown,evidence:unknown,approval:unknown,afterSpend?:()=>never)=>
      current().confirm(session,evidence,approval,afterSpend),
    interrupt:()=>current().recovery.interrupt(),
    recheck:(statement:unknown)=>current().recovery.recheck(statement),
    issueAgain:(session:unknown,response:unknown)=>current().recovery.issue(session,response),
    recover:(session:unknown,response:unknown,approval:unknown)=>current().recovery.confirm(session,response,approval),
  }
}

export function exerciseSupplierCredit(root:string,op:'credit'|'credit-replay',credit:unknown=sample) {
  check(op==='credit' || op==='credit-replay')
  const archive = store(root)
  const {before,record} = reconstruct(root,credit)
  const {summary} = record
  const register = creditRegister(root,before.anchor)
  const verifyBalance = ()=>{
    const after = recover(root)
    check(isDeepStrictEqual(before,after) && after.customerCents-before.customerCents===summary.customerDeltaCents)
  }
  const verifyLocal = ()=>check(isDeepStrictEqual(archive.load('supplier-credit'),record))
  if (register.alreadyAccepted(record)) {
    // A pre-credit restore has neither local file. Any surviving file must have its valid mate.
    if (archive.hasCredit()) verifyLocal()
    verifyBalance()
    return {recorded:false,summary}
  }
  check(op==='credit' && !archive.hasCredit())
  register.recordOnce(record,()=>{
    archive.save('supplier-credit',record)
    verifyLocal()
    verifyBalance()
  })
  return {recorded:true,summary}
}
