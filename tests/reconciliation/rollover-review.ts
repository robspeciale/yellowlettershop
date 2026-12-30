import { lstatSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { BillingBook, billingClaim, transferEvent } from '@/lib/orders/billing-reservation'
import { fictionalYlsJob } from '@/lib/orders/paf-simulation'
import { fingerprint, ReviewConflict } from '@/lib/reconciliation/journal'
import { opening, reconcile, rehearsal } from './month-end-review'
import { store } from './rollover-store'
import { creditRegister, openCreditRegister } from './credit-register'
import december from './month-end.json'
import january from './rollover.json'

const cents=z.number().safe().int().positive().max(1_000_000)
const line=z.object({receipt:z.enum(['SIM-003','SIM-004','SIM-005']),cents}).strict()
export const januaryStatement=z.object({
  statement:z.literal('SIM-2027-01'),previous:z.literal('SIM-2026-12'),
  account:z.literal('SIM-A'),currency:z.literal('USD'),totalCents:cents,
  lines:z.array(line).length(3),
  claims:z.object({
    yls:z.array(line.extend({id:z.string().regex(/^Y[1-9]$/)})).min(1).max(2),
    tessaras:z.array(line.extend({id:z.string().regex(/^T[1-9]$/)})).min(1).max(2),
  }).strict(),
}).strict()
const {statement:period,previous,account,currency,totalCents,lines,claims}=january
export const januarySource=()=>structuredClone({statement:period,previous,account,currency,totalCents,lines,claims})
const digest=(v:unknown)=>fingerprint(JSON.stringify(v))
type Stage='december'|'january'|'replay'

function check(value:unknown):asserts value {
  if (!value) throw new ReviewConflict()
}

export function decemberClose() {
  const data=opening()
  const resolved=reconcile(data,december.correction)
  const entries=[...data.claims.yls,...data.claims.tessaras].filter(entry=>
    resolved.allocations.get(entry.id)===entry.cents)
  check(resolved.totals.heldCents===0 && entries.length===data.lines.length &&
    new Set(entries.map(entry=>entry.receipt)).size===entries.length)
  return {statement:data.statement,account:data.account,currency:data.currency,
    correction:{...december.correction},revision:resolved.revision,blocked:resolved.totals.blocked,entries}
}

export function compareRollover(prior:unknown,source:unknown) {
  // Verify the complete, corrected close before considering a single January claim.
  const trusted=decemberClose()
  check(isDeepStrictEqual(prior,trusted))
  const next=januaryStatement.parse(source)
  const rows=[...next.claims.yls,...next.claims.tessaras]
  check(rows.length===3 && new Set(rows.map(c=>c.id)).size===rows.length &&
    new Set(next.lines.map(l=>l.receipt)).size===next.lines.length &&
    next.lines.reduce((sum,l)=>sum+l.cents,0)===next.totalCents)
  const consumed=new Set<string>(trusted.entries.map(c=>c.receipt))
  const priorClaims=new Set([...trusted.blocked,...trusted.entries.map(c=>c.id)])
  const blocked=new Set([...trusted.blocked,...rows.map(c=>c.id)])
  const added:typeof rows=[]
  let duplicateCents=0
  for (const item of next.lines) {
    // Within this supplier account, changing claimant, amount or month never refreshes a receipt.
    if (consumed.has(item.receipt)) {
      duplicateCents+=item.cents
      continue
    }
    const contenders=rows.filter(row=>row.receipt===item.receipt)
    const match=contenders[0]
    check(contenders.length===1 && match.cents===item.cents && !priorClaims.has(match.id))
    added.push(match)
    blocked.delete(match.id)
  }
  const entries=[...trusted.entries,...added]
  const sum=(list:typeof entries,prefix:string)=>
    list.reduce((total,entry)=>total+(entry.id.startsWith(prefix)?entry.cents:0),0)
  const ylsCents=sum(added,'Y')
  const tessarasCents=sum(added,'T')
  check(ylsCents+tessarasCents+duplicateCents===next.totalCents)
  const summary={ylsCents,tessarasCents,duplicateCents,blocked:[...blocked].sort(),
    uniqueReceipts:new Set(entries.map(c=>c.receipt)).size,cumulativeCents:sum(entries,''),
    cumulativeYlsCents:sum(entries,'Y'),cumulativeTessarasCents:sum(entries,'T')}
  return {summary,added}
}

function verifyDecember(history:string) {
  // No silent creation of a replacement staff journal during recovery.
  check(lstatSync(history).isDirectory())
  const session=rehearsal(history)
  const one=session.inspect('Y1')
  const two=session.inspect('Y2')
  const close=decemberClose()
  for (const [id,row] of [['Y1',one],['Y2',two]] as const) {
    check(row.status==='resolved' && row.recorded===close.entries.find(c=>c.id===id)?.cents)
  }
  check(isDeepStrictEqual(two.audit.map(a=>a.command.action),['flag','match']))
  return {close,history:digest([one.audit,two.audit])}
}

// Reconstruct the interrupted fictional CASS reservation from the same deterministic events.
// No supplier, customer fee, credit or release action participates in this accounting check.
function verifyNewExpense(record:{id:string;receipt:string;cents:number}) {
  check(record.id==='Y3' && record.receipt==='SIM-004')
  const book=new BillingBook()
  const job={...fictionalYlsJob('Alder'),job:'YLS-1104',draft:'YLS-1104',attempt:'YLS-1104',
    service:'cass' as const,rows:5,costCents:100}
  const claim=billingClaim(job,['a','b','c','d','e'],Date.parse('2027-01-15T12:00:00Z'))
  check(claim.cost===record.cents)
  book.apply(claim,job.ownerRef)
  let transfer:string|undefined
  for (const step of ['uploaded','requested','confirmed','downloading'] as const) {
    const event=transferEvent(claim,step,'00000000-0000-4000-a000-000000000004')
    book.apply(event,job.ownerRef)
    transfer=event.transfer
  }
  book.apply({type:'reconcile',reason:'reviewed',binding:claim.binding,transfer,cents:record.cents},job.ownerRef)
  const result=book.summary()
  check(!result.unresolved && result.reservations===1 && result.attempts===1 && !result.feeCents &&
    !result.creditCents && !result.settlements && result.spentCents===record.cents)
  return {expense:{binding:claim.binding,transfer,cents:result.spentCents},billing:result}
}

function runStoredStage(root:string,stage:Stage) {
  check(process.env.NODE_ENV==='test' && ['december','january','replay'].includes(stage))
  const archive=store(root,stage==='december')
  if (stage==='december') {
    const session=rehearsal(archive.history)
    session.hold()
    session.correct(december.correction)
    session.record(session.ticket('Y2'))
    const totals=session.verifyRecorded()
    const record=verifyDecember(archive.history)
    archive.save('december',record)
    check(isDeepStrictEqual(archive.load('december'),record))
    openCreditRegister(root,digest(record))
    return {stage,totals,uniqueReceipts:record.close.entries.length,anchor:digest(record)}
  }

  const prior=archive.load('december')
  const restored=verifyDecember(archive.history)
  check(isDeepStrictEqual(prior,restored))
  const source=januarySource()
  const {summary,added}=compareRollover(restored.close,source)
  const entry=added.find(c=>c.id==='Y3')
  check(entry)
  const anchor=digest(prior)
  const {expense,billing}=verifyNewExpense(entry)
  const record={anchor,source:digest(source),summary,added,expense}
  if (stage==='january') {
    check(!archive.hasCredit())
    creditRegister(root,anchor).available()
    archive.save('january',record)
  }
  check(isDeepStrictEqual(archive.load('january'),record))
  return {stage,anchor,summary,posted:stage==='january'?added.map(c=>c.id):[],decision:digest(record),billing}
}

export const replayForCredit = (root:string)=>runStoredStage(root,'replay')

export function runStage(root:string,stage:Stage) {
  const result = runStoredStage(root,stage)
  if (result.stage==='december') return result
  const {anchor,summary,posted,decision} = result
  return {stage:result.stage,anchor,summary,posted,decision}
}
