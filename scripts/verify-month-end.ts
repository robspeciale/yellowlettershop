// Local rehearsal only. Run from YLS with NODE_ENV=test and both project checkouts present.
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { opening, reconcile, rehearsal } from '../tests/reconciliation/month-end-review'
import sample from '../tests/reconciliation/month-end.json'

type Entry = typeof sample.claims.yls[number]
type Summary = typeof sample.expected.initial
type Peer = {
  monthEnd: (source:()=>unknown, proof:()=>unknown, previous:Entry[], local?:{T1:string; T2:string})=>{
    review:()=>{summary:Summary; sourceRevision:string; revision:string}
    record:(revision:string)=>{summary:Summary; added:string[]}
    entries:()=>Entry[]
  }
}

async function verify() {
  if (process.env.NODE_ENV!=='test') throw Error('Only the local test environment is supported')
  const tessaras = resolve(__dirname,'../../../data-management/tessaras')
  const other = readFileSync(join(tessaras,'tests/unit/validation/month-end.json'))
  const here = readFileSync(resolve(__dirname,'../tests/reconciliation/month-end.json'))
  assert(here.equals(other),'Stop. The fictional statements differ.')

  // Load only the peer's pure test register. No network, databases, accounts or staff sessions.
  const peer:Peer = await import(join(tessaras,'src/lib/validation/billing/reconciliation/month-end.ts'))
  const source = opening()
  // A different amount cannot make a competing claim disappear in either app.
  for (const app of ['yls','tessaras'] as const) {
    const changed = opening()
    changed.claims[app][1].cents+=1
    const conflict = peer.monthEnd(()=>changed,()=>null,[changed.claims.yls[0]])
    const view = conflict.review()
    const local = reconcile(changed)
    assert.equal(view.sourceRevision,local.sourceRevision)
    assert.equal(view.revision,local.revision)
    assert.deepEqual(view.summary,local.totals)
    assert.deepEqual(view.summary.blocked,['T2','Y2'])
    assert.deepEqual(conflict.record(view.revision).added,['T1'])
  }
  const yls = rehearsal()
  const existing = yls.inspect('Y1')
  assert.equal(existing.recorded,source.claims.yls[0].cents)
  const prior = [source.claims.yls[0]]
  let proof:unknown = null
  const register = peer.monthEnd(()=>source,()=>proof,prior)
  const first = register.review()
  const expected = reconcile(source)
  assert.equal(first.sourceRevision,expected.sourceRevision)
  assert.equal(first.revision,expected.revision)
  // A statement-only review must not authorize a locally bound Tessaras decision.
  const bound = peer.monthEnd(()=>source,()=>proof,prior,{
    T1:'00000000-0000-4000-8000-000000000001', T2:'00000000-0000-4000-8000-000000000002',
  })
  assert.equal(bound.review().sourceRevision,first.sourceRevision)
  assert.notEqual(bound.review().revision,first.revision)
  assert.throws(()=>bound.record(first.revision))
  assert.deepEqual(bound.entries(),prior)
  assert.deepEqual(first.summary,expected.totals)
  assert.deepEqual(first.summary,sample.expected.initial)
  yls.hold()
  const stale = yls.ticket('Y2')
  assert.throws(()=>yls.record(stale))
  assert.deepEqual(register.record(first.revision).added,['T1'])
  assert.deepEqual(register.record(first.revision).added,[])
  assert.deepEqual(register.entries().map(c=>c.id),['Y1','T1'])
  assert.deepEqual(yls.verifyRecorded(),first.summary)

  // Both reviewers must refresh even though the local case version has not changed.
  proof = {...sample.correction,sourceRevision:first.sourceRevision}
  yls.correct(sample.correction)
  assert.throws(()=>register.record(first.revision))
  assert.throws(()=>yls.record(stale))
  const refreshed = register.review()
  const confirmed = reconcile(source,sample.correction)
  assert.equal(refreshed.revision,confirmed.revision)
  assert.deepEqual(refreshed.summary,confirmed.totals)
  assert.deepEqual(refreshed.summary,sample.expected.corrected)
  const ticket=yls.ticket('Y2')
  yls.record(ticket)
  assert.throws(()=>yls.record(ticket))
  assert.deepEqual(yls.verifyRecorded(),refreshed.summary)
  assert.deepEqual(register.record(refreshed.revision).added,['Y2'])
  assert.deepEqual(yls.inspect('Y1'),existing)

  // Rebuild from the statement entries as if the last acknowledgement were lost.
  const entries = register.entries()
  const restored = peer.monthEnd(()=>source,()=>proof,entries)
  const replay = restored.record(restored.review().revision)
  assert.deepEqual(replay.added,[])
  assert.deepEqual(restored.entries(),entries)
  assert.equal(new Set(entries.map(c=>c.receipt)).size,source.lines.length)
  assert.equal(entries.length,source.lines.length)
  assert.equal(entries.reduce((sum,c)=>sum+c.cents,0),source.totalCents)
  for (const line of source.lines) {
    const entry=entries.find(c=>c.receipt===line.receipt)
    assert(entry && entry.cents===line.cents && confirmed.allocations.get(entry.id)===entry.cents)
  }
  proof = null
  assert.throws(()=>restored.review(),'Lost correction must not reopen a recorded receipt')

  console.log(JSON.stringify({ statement:source.statement, currency:source.currency, cents:source.totalCents,
    initial:first.summary, corrected:refreshed.summary, uniqueReceipts:entries.length, replayAdds:replay.added.length }))
}

verify().catch(error=>{ console.error(error); process.exitCode=1 })
