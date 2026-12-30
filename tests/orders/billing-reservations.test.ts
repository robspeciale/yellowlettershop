import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'mocha'
import { LocalCassSimulation } from '@/lib/orders/cass-simulation'
import { createPafLedger, fictionalYlsJob, type YlsPafJob } from '@/lib/orders/paf-simulation'
import { readPafLedger } from '@/lib/orders/paf-ledger'
import { estimateValidationCents } from '@/lib/orders/pilot-validation'
import { providerAvailable } from '@/lib/orders/accuzip-mode'
import shared from './fixtures/billing-reservations.json'

function example(ledger=createPafLedger(), suffix='one', rows=10) {
  const job:YlsPafJob = {
    ...fictionalYlsJob(), service:'cass', job:'job-'+suffix, draft:'draft-'+suffix,
    attempt:'attempt-'+suffix, rows, costCents:estimateValidationCents(rows) ?? 100,
  }
  const guid = randomUUID()
  const ids = Array.from({length:rows},(_,i)=>'recipient-'+i)
  const restart = (data=job) => new LocalCassSimulation({ledger,current:()=>data,selected:()=>ids})
  const app = restart()
  const summary = () => readPafLedger(ledger,[job.team,job.supplier,job.ownerRef]).billing.summary()
  function download() {
    assert(restart().uploaded(guid))
    assert(restart().claimProcessing(guid))
    assert(restart().confirm(guid))
    assert(restart().claimDownload(guid))
  }
  function complete() {
    assert(restart().save(guid,ids.slice().reverse()))
    assert(restart().finish(guid))
  }
  function process() {
    assert(app.start())
    download()
    complete()
  }
  return {ledger,job,guid,ids,restart,app,summary,download,complete,process}
}

describe('Single-use YLS billing reservations',()=>{
  it('uses the agreed ten outcomes without an extra debit or credit',()=>{
    assert.equal(shared.version,1)
    assert.equal(new Set(shared.cases.map(c=>c.id)).size,10)
    for (const {id,...expected} of shared.cases) {
      const t = example()
      const {app,job,ids,guid,restart} = t
      switch (id) {
        case 'concurrent': {
          const first = readPafLedger(t.ledger,[job.team,job.supplier,job.ownerRef])
          assert(app.start())
          assert.throws(()=>first.append({type:'link',ref:randomUUID(),revision:1}))
          assert(!restart().start())
          t.download()
          t.complete()
          break
        }
        case 'retry-new-key':
          t.process()
          job.attempt = 'different'
          assert(!restart().start())
          break
        case 'changed-selection':
          t.process()
          job.selection = 'updated'
          ids[0] = 'another-recipient'
          assert(!restart().start())
          break
        case 'wrong-scope': {
          assert(app.start())
          t.download()
          assert(app.save(guid,ids))
          const other = restart({...job,team:'team-b',actorTeam:'team-b',listTeam:'team-b'})
          assert(!other.finish(guid))
          assert(!other.reconcile(0,'reviewed',guid))
          break
        }
        case 'lost-response-restart':
          assert(app.start())
          assert(!restart().start())
          assert(!restart().finish(guid))
          break
        case 'partial-results':
          assert(app.start())
          t.download()
          assert(!app.save(guid,ids.slice(1)))
          assert(!restart().claimDownload(guid))
          assert(!restart().finish(guid))
          break
        case 'duplicate-completion':
          t.process()
          assert(!restart().finish(guid))
          assert(!restart().save(guid,ids))
          assert(!app.reconcile(999,'reviewed',guid))
          break
        case 'late-confirmation':
          assert(app.start())
          assert(!restart().start())
          t.download()
          t.complete()
          assert(!restart().finish(guid))
          break
        case 'changed-cost':
          t.process()
          job.costCents++
          assert(!restart().start())
          break
        case 'invalid-input':
          job.rows = 0
          assert(!app.start())
          break
        default: assert.fail('Unimplemented shared scenario')
      }
      const {reservations,attempts,settlements,spentCents,feeCents,creditCents,unresolved} = t.summary()
      assert.deepEqual({reservations,attempts,settlements},expected,id)
      assert.equal(spentCents,reservations*100,id)
      assert.equal(unresolved,reservations>settlements,id)
      assert.equal(feeCents,0)
      assert.equal(creditCents,0)
    }
  })

  it('preserves the input binding when a claimed job is edited or replayed by another actor scope',()=>{
    const t = example()
    assert(t.app.start())
    const changes:Partial<YlsPafJob>[] = [
      {team:'other',listTeam:'other',actorTeam:'other'}, {ownerRef:'other',listOwner:'other',authorizedOwner:'other'},
      {supplier:'other'}, {draft:'other'}, {job:'other'}, {attempt:'other'}, {selection:'other'},
      {list:'other'}, {revision:2,listRevision:2}, {format:'other'}, {purpose:'other'}, {costCents:400},
      {actor:null}, {authorized:false}, {mailingRights:false}, {billingApproved:false}, {reconciled:false},
      {source:'melissa'}, {source:'purchased'}, {service:'ncoalink'}, {genuine:false}, {standalone:true},
    ]
    for (const change of changes) {
      const other = t.restart({...t.job,...change})
      assert(!other.start())
      assert(!other.uploaded(t.guid))
      assert(!other.reconcile(0,'reviewed'))
    }
    const old = t.ids[0]
    t.ids[0] = 'replacement'
    assert(!t.app.uploaded(t.guid))
    t.ids[0] = old
    t.ids.reverse()
    t.download()
    t.complete()
    assert.equal(t.summary().spentCents,100)
  })

  it('requires the same supplier receipt, one claim per effect and matched rows before finalization',()=>{
    const t = example()
    const {app,guid,ids,restart} = t
    const wrong = randomUUID()
    assert(!app.uploaded(guid))
    assert(app.start())
    assert(!app.start())
    assert(!app.confirm(guid))
    assert(!app.uploaded('not-a-guid'))
    assert(app.uploaded(guid.toUpperCase()))
    assert(!app.uploaded(guid))
    assert(!app.claimProcessing(wrong))
    assert(app.claimProcessing(guid))
    assert(!restart().claimProcessing(guid))
    assert(!app.claimDownload(guid))
    assert(!app.confirm(wrong))
    assert(app.confirm(guid))
    assert(!app.confirm(guid))
    assert(!app.claimDownload(wrong))
    assert(app.claimDownload(guid))
    assert(!restart().claimDownload(guid))
    for (const rows of [[],ids.slice(1),[...ids,'extra'],[...ids.slice(1),ids[1]],[...ids.slice(1),'unknown']]) {
      assert(!restart().save(guid,rows))
    }
    assert(!app.save(wrong,ids))
    assert(!app.finish(guid))
    assert(app.save(guid,ids))
    assert(!app.finish(wrong))
    assert(!restart().reconcile(0,'cancelled',guid))
    assert(restart().finish(guid))
    assert(!app.finish(guid))
    assert.deepEqual(t.summary(),{
      reservations:1,attempts:1,processingClaims:1,downloadClaims:1,settlements:1,unresolved:false,
      spentCents:100,remainingCents:1900,feeCents:0,creditCents:0,
    })
    const next = example(t.ledger,'two')
    assert(next.app.start())
    assert(!next.app.uploaded(guid))
    assert(next.summary().unresolved)
    assert.equal(next.summary().settlements,1)
  })

  it('stops retrieval at 45 days from the original attempt, even after restart',()=>{
    const created = Date.UTC(2028,1,1,18,15)
    const cutoff = Date.UTC(2028,2,17,18,15)
    for(const offset of [-1,0,1]) {
      const {ledger,job,ids,guid,summary} = example()
      let time = created
      const restart = () => new LocalCassSimulation({ledger,current:()=>job,selected:()=>ids,now:()=>time})
      assert(restart().start())
      time = created-1
      assert(!restart().uploaded(guid))
      time = created+1
      assert(restart().uploaded(guid))
      assert(restart().claimProcessing(guid))
      assert(restart().confirm(guid))
      time = cutoff+offset
      assert.equal(restart().claimDownload(guid),offset<0)
      time = cutoff+100
      assert(!restart().claimDownload(guid))
      assert.equal(restart().save(guid,ids),offset<0)
      assert.equal(restart().finish(guid),offset<0)
      assert.equal(summary().unresolved,offset>=0)
      assert.equal(summary().spentCents,100)
    }
  })

  it('holds new batches after interruption and reconciles only original costs exactly once',()=>{
    for (const reason of ['failed','cancelled','reviewed'] as const) {
      const t = example()
      const next = example(t.ledger,'next')
      assert(t.app.start())
      assert(t.app.uploaded(t.guid))
      assert(!next.app.start())
      assert(!t.app.reconcile(500,reason))
      assert(!t.app.reconcile(500,reason,randomUUID()))
      assert(!t.app.reconcile(-1,reason,t.guid))
      const cost = reason==='reviewed'?2100:0
      assert(t.restart().reconcile(cost,reason,t.guid))
      assert(!t.restart().reconcile(cost,reason,t.guid))
      assert(!t.app.claimProcessing(t.guid))
      assert(!t.app.start())
      assert.equal(t.summary().spentCents,Math.max(100,cost))
      assert.equal(t.summary().settlements,0)
      assert.equal(t.summary().unresolved,false)
      assert.equal(next.app.start(),cost<2000)
    }
  })

  it('holds the same job, attempt and draft across revisions while enforcing both pilot limits',()=>{
    const t = example()
    t.process()
    const other = example(t.ledger,'two')
    for (const change of [
      {job:t.job.job.toUpperCase()}, {attempt:t.job.attempt}, {draft:t.job.draft.toUpperCase(),revision:2,listRevision:2},
    ]) assert(!other.restart({...other.job,...change}).start())
    for (const [count,limit] of [[10,5],[199,5],[1000,3]]) {
      const root = createPafLedger()
      for(let i=0;i<limit;i++) example(root,String(i),count).process()
      const blocked = example(root,'blocked',count)
      assert(!blocked.app.start())
      assert.equal(blocked.summary().reservations,limit)
      assert.equal(blocked.summary().spentCents,limit*blocked.job.costCents)
    }
  })

  it('rejects a fresh single, padded, over-limit, duplicate or mispriced selection before any claim',()=>{
    for (const count of [1,1001]) assert(!example(undefined,'invalid',count).app.start())
    const t = example()
    for (const change of [{genuine:false},{costCents:101},{billingApproved:false},{standalone:true}]) {
      assert(!t.restart({...t.job,...change}).start())
    }
    t.ids[0] = t.ids[1]
    assert(!t.app.start())
    assert.equal(t.summary().reservations,0)
    assert(!providerAvailable(10,{ACCUZIP_API_KEY:'synthetic'}))
  })

  it('reports a damaged checkpoint separately and never claims another operation',()=>{
    const t = example()
    assert(t.app.start())
    assert(!t.app.start())
    assert.equal(t.app.lastHold,'evidence')
    assert(t.app.uploaded(t.guid))
    assert.equal(t.app.lastHold,null)
    // Simulate interruption after the next exclusive slot was taken, before writing its event.
    writeFileSync(join(t.ledger+'.checkpoints','00000003.json'),'{',{flag:'wx'})
    const worker = t.restart()
    assert(!worker.claimProcessing(t.guid))
    assert.equal(worker.lastHold,'journal')
    assert(!t.restart().start())
    assert.equal(readdirSync(t.ledger).length,2)
  })

  it('keeps raw receipt, team and selected row references out of the stored history',()=>{
    const t = example()
    t.process()
    const text = readdirSync(t.ledger).map(file=>readFileSync(join(t.ledger,file),'utf8')).join('')
    for (const value of [t.guid,t.job.ownerRef,t.job.team,t.job.list,t.job.selection,t.job.job,t.job.attempt,...t.ids]) {
      assert(!text.includes(value))
    }
  })
})
