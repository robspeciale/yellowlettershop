// Local statement rehearsal. No application route or supplier client imports this module.
import { randomBytes } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { fingerprint } from '@/lib/reconciliation/journal'
import { review, ReviewConflict } from '@/lib/reconciliation/service'
import sample from './month-end.json'

const cents = z.number().int().positive().safe()
const amount = z.object({ receipt:z.enum(['SIM-001','SIM-002','SIM-003']), cents }).strict()
const snapshot = z.object({
  statement:z.literal('SIM-2026-12'), account:z.literal('SIM-A'), currency:z.literal('USD'),
  totalCents:cents, lines:z.array(amount).length(3),
  claims:z.object({
    yls:z.array(amount.extend({ id:z.enum(['Y1','Y2']) })).length(2),
    tessaras:z.array(amount.extend({ id:z.enum(['T1','T2']) })).length(2),
  }).strict(),
}).strict()

// Expected totals and the later correction are deliberately outside the initial snapshot.
const { statement, account, currency, totalCents, lines, claims } = sample
const original = { statement, account, currency, totalCents, lines, claims }
const byReceipt = (a:{ receipt:string },b:{ receipt:string }) => a.receipt.localeCompare(b.receipt)
const byId = (a:{ id:string },b:{ id:string }) => a.id.localeCompare(b.id)
function canonical(input:unknown) {
  const data = snapshot.parse(input)
  data.lines.sort(byReceipt)
  data.claims.yls.sort(byId)
  data.claims.tessaras.sort(byId)
  const rows = [...data.claims.yls,...data.claims.tessaras]
  if (new Set(rows.map(c=>c.id)).size!==rows.length ||
      new Set(data.lines.map(l=>l.receipt)).size!==data.lines.length ||
      data.lines.reduce((sum,row)=>sum+row.cents,0)!==data.totalCents) throw new ReviewConflict()
  return data
}
const trusted = canonical(original)
const verified = Object.freeze(z.object({
  evidence:z.literal('SIM-VERIFY-003'),receipt:z.literal('SIM-003'),
  withdraw:z.literal('T2'),confirm:z.literal('Y2'),
}).strict().parse(sample.correction))
export const opening = () => structuredClone(trusted)

export function reconcile(input:unknown, correction?:unknown) {
  if (process.env.NODE_ENV!=='test') throw Error('Use the isolated test environment')
  const data = canonical(input)
  const all = [...data.claims.yls,...data.claims.tessaras]
  if (correction!==undefined) {
    // Only the supplied follow-up for the same complete evidence can withdraw a claim.
    const pair = all.filter(c=>c.receipt===verified.receipt)
    if (!isDeepStrictEqual(data,trusted) || !isDeepStrictEqual(correction,verified) ||
        pair.length!==2 ||
        !pair.some(c=>c.id===verified.withdraw) || !pair.some(c=>c.id===verified.confirm)) {
      throw new ReviewConflict()
    }
  }
  const withdrawn = correction===undefined ? null : verified.withdraw
  const blocked = new Set<string>(all.map(c=>c.id))
  const allocations = new Map<string,number>()
  const totals = { ylsCents:0, tessarasCents:0, heldCents:0, blocked:[] as string[] }
  for (const line of data.lines) {
    // Compare receipt identity before considering cost. A mismatched amount cannot break a tie.
    const candidates = all.filter(c=>c.id!==withdrawn && c.receipt===line.receipt)
    const claim = candidates[0]
    if (candidates.length!==1 || claim.cents!==line.cents) {
      totals.heldCents+=line.cents
      continue
    }
    blocked.delete(claim.id)
    allocations.set(claim.id,line.cents)
    if (data.claims.yls.some(row=>row.id===claim.id)) totals.ylsCents+=line.cents
    else totals.tessarasCents+=line.cents
  }
  totals.blocked=[...blocked].sort()
  const sourceRevision = fingerprint(JSON.stringify(data))
  const proof = correction===undefined ? null : {...verified,sourceRevision}
  // Joint comparison omits private reservation bindings. Each app checks its own before recording.
  const revision = fingerprint(JSON.stringify([sourceRevision,proof,null]))
  return { totals, allocations, sourceRevision, revision }
}

// The original cases and raw references stay within YLS. Only aliases appear in the shared file.
const local = {
  Y1: { job:'YLS-1041', line:'SL-401', receipt:'RC-82402', alias:'SIM-001' },
  Y2: { job:'YLS-1043', line:'SL-403', receipt:'RC-82419', alias:'SIM-003' },
} as const
type LocalId = keyof typeof local
const actor = 'staff-demo'

export function rehearsal(root=join(tmpdir(),'yls-review-'+randomBytes(12).toString('hex'))) {
  if (process.env.NODE_ENV!=='test') throw Error('Use the isolated test environment')
  const current = () => review(actor,undefined,root)
  let evidence:typeof sample.correction|undefined
  const assess = () => reconcile(opening(),evidence)
  function inspect(id:LocalId) {
    const queue = current()
    const link = local[id]
    const claim = trusted.claims.yls.find(c=>c.id===id)
    const item = queue.rows.find(r=>r.id===link.job)
    const line = queue.lines.find(l=>l.id===link.line)
    if (!claim || claim.receipt!==link.alias || !item || item.issue!=='exact' ||
        item.receipt!==link.receipt || line?.receipt!==item.receipt || line.job!==item.id ||
        item.expected!==claim.cents || line.cents!==claim.cents) throw new ReviewConflict()
    return item
  }
  function ticket(id:LocalId) {
    return {id,version:inspect(id).version,revision:assess().revision}
  }
  function record(candidate:ReturnType<typeof ticket>) {
    const { id,version,revision } = candidate
    const item = inspect(id)
    const result = assess()
    if (result.revision!==revision || result.allocations.get(id)!==item.expected ||
        item.version!==version || item.recorded!==null) throw new ReviewConflict()
    review(actor,{caseId:item.id,version,lineId:local[id].line,action:'match',reason:'receipt_verified'},root)
  }
  function hold() {
    const item = inspect('Y2')
    if (!assess().totals.blocked.includes('Y2') || item.status!=='open') throw new ReviewConflict()
    review(actor,{caseId:item.id,version:item.version,lineId:null,action:'flag',reason:'await_evidence'},root)
  }
  function correct(proof:unknown) {
    if (evidence || proof===undefined || inspect('Y2').status!=='held') throw new ReviewConflict()
    reconcile(opening(),proof)
    evidence = verified
  }
  function verifyRecorded() {
    const { allocations,totals } = assess()
    let ylsCents=0
    for (const id of ['Y1','Y2'] as const) {
      const row = inspect(id)
      if (row.recorded!==(allocations.get(id)??null)) throw new ReviewConflict()
      ylsCents+=row.recorded??0
    }
    if (ylsCents+totals.tessarasCents+totals.heldCents!==trusted.totalCents) throw new ReviewConflict()
    return {...totals,ylsCents}
  }
  return {ticket,record,hold,correct,inspect,verifyRecorded}
}
