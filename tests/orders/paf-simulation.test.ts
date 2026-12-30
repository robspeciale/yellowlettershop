import { strict as assert } from 'node:assert'
import { readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import {
  createPafLedger, fictionalYlsJob, YlsPafSimulation, type YlsPafJob,
} from '@/lib/orders/paf-simulation'
import type { PafClient, PafView } from '@/lib/paf/contract'
import { orchard, examples } from '@/lib/paf/fixtures'
import { readPafLedger } from '@/lib/orders/paf-ledger'
import { LocalCassSimulation } from '@/lib/orders/cass-simulation'

const now = '2026-12-19T08:10:00.000Z'
const pafId = 'SIM-123450000000ABCD'
function rehearsal(job = fictionalYlsJob(), ledger = createPafLedger()) {
  const view:PafView = {
    ref:randomUUID(), revision:2, nextAction:'Recheck before use.', status:'verified',
    verifiedAt:'2026-12-19T08:00:00.000Z', expiresAt:'2026-12-20T08:00:00.000Z',
  }
  const checks:Parameters<PafClient['verify']>[0][] = []
  let requests = 0, statuses = 0, handoffs = 0
  const client:PafClient = {
    async request(input) {
      requests++
      assert.equal(input.ownerRef,job.ownerRef)
      return { ...view, revision:1, status:'pending', verifiedAt:null, expiresAt:null }
    },
    async status(input) {
      statuses++
      assert.equal(input.ref,view.ref)
      return view
    },
    async verify(input) {
      checks.push(input)
      return { decision:'allow', revision:input.revision, pafId }
    },
    async revoke(input) {
      assert.equal(input.ref,view.ref)
      return { ...view, revision:3, status:'revoked' }
    },
  }
  const config = {
    client, ledger, current:() => job, now:() => new Date(now),
    receipt:async ():Promise<'confirmed' | 'unknown' | {confirmed:true; guid:string}> => { handoffs++; return 'confirmed' },
  }
  const restart = () => new YlsPafSimulation(config)
  const app = restart()
  const link = () => app.request(orchard,'intake-a')
  const counts = () => ({ requests, statuses, checks:checks.length, handoffs })
  return { app, restart, job, link, ledger, config, client, view, checks, counts }
}

describe('YLS PAF-1 local NCOALink simulation', () => {
  it('keeps registration, checkout and ordinary CASS outside the exchange', async () => {
    const t = rehearsal()
    for (const service of ['signup','checkout','cass'] as const) {
      t.job.service = service
      assert.equal(await t.app.submit(),'independent')
      await assert.rejects(t.link)
      await assert.rejects(t.app.status())
    }
    assert.deepEqual(t.counts(),{ requests:0, statuses:0, checks:0, handoffs:0 })
  })

  it('requires a matching fictional owner and independent local permissions before any request', async () => {
    const t = rehearsal()
    await assert.rejects(t.app.request(examples[2],'wrong-owner'))
    await assert.rejects(t.app.request({ ...orchard, email:'wrong@example.invalid' },'changed'))
    await assert.rejects(t.app.request(orchard,''))
    assert.equal(await t.app.submit(),'held')
    const blocked:Partial<YlsPafJob>[] = [
      { actor:null }, { authorized:false }, { actorTeam:'team-b' }, { team:'team-b' }, { listTeam:'team-b' },
      { ownerRef:'owner-b' }, { authorizedOwner:'owner-b' }, { listOwner:'owner-b' }, { supplier:'supplier-b' },
      { purpose:'prospecting' }, { listRevision:2 }, { billingApproved:false }, { mailingRights:false },
      { source:'melissa' }, { source:'purchased' }, { standalone:true }, { format:'yellow_letter' },
      { genuine:false }, { rows:1 }, { rows:1001 }, { rows:2 }, { costCents:1 }, { reconciled:false },
    ]
    for (const update of blocked) {
      Object.assign(t.job,fictionalYlsJob(),update)
      await assert.rejects(t.link)
      assert.equal(await t.app.submit(),'held')
    }
    assert.deepEqual(t.counts(),{ requests:0, statuses:0, checks:0, handoffs:0 })
  })

  it('requires independently verified matching evidence to reuse a one-piece result', async () => {
    const t = rehearsal()
    const j = t.job
    j.rows = 1
    j.prior = {
      team:j.team, ownerRef:j.ownerRef, supplier:j.supplier, list:j.list, revision:j.revision,
      selection:j.selection, purpose:j.purpose, rows:1, verified:true, verifiedAt:now, rules:'ncoalink-sim-v1',
    }
    assert.equal(await t.app.submit(),'reused')
    for (const mismatch of [
      { team:'other' }, { list:'other' }, { selection:'other' }, { purpose:'marketing' }, { rows:2 },
      { ownerRef:'other' }, { supplier:'other' }, { revision:2 }, { verifiedAt:'2026-12-18T08:10:00.000Z' },
      { verifiedAt:'2026-12-19T08:11:00.000Z' },
    ]) {
      const original:NonNullable<YlsPafJob['prior']> = j.prior
      j.prior = { ...original, ...mismatch }
      assert.equal(await t.app.submit(),'held')
      j.prior = original
    }
    j.source = 'melissa'
    assert.equal(await t.app.submit(),'held')
    assert.deepEqual(t.counts(),{ requests:0, statuses:0, checks:0, handoffs:0 })
  })

  it('checks each job against a fresh scoped decision and stores no personal fields or PAF ID', async () => {
    const t = rehearsal()
    assert.equal((await t.link()).status,'pending')
    assert.equal(await t.app.submit(),'simulated')
    assert.equal(await t.restart().submit(),'held')
    Object.assign(t.job,{ job:'job-b', attempt:'attempt-b', draft:'DRAFT-A', revision:2, listRevision:2 })
    assert.equal(await t.app.submit(),'held')
    t.job.draft = 'draft-b'
    assert.equal(await t.restart().submit(),'simulated')
    assert.deepEqual(t.counts(),{ requests:1, statuses:4, checks:2, handoffs:2 })
    assert.notEqual(t.checks[0].key,t.checks[1].key)
    assert.deepEqual(t.checks[1],{
      key:t.checks[1].key, job:'job-b', attempt:'attempt-b', ref:t.view.ref, ownerRef:'owner-a', revision:2,
    })
    for (const path of readdirSync(t.ledger)) {
      const segment = readFileSync(join(t.ledger,path),'utf8')
      for (const privateValue of [pafId, orchard.email, orchard.company, orchard.street, 'owner-a']) {
        assert.equal(segment.includes(privateValue),false)
      }
    }
  })

  it('applies both cumulative rehearsal limits across restarts and approved links', async () => {
    for (const [rows,costCents,limit] of [[10,100,5],[199,400,5],[1000,600,3]]) {
      const t = rehearsal()
      Object.assign(t.job,{ rows, costCents })
      await t.link()
      const second = rehearsal(fictionalYlsJob('owner-b'),t.ledger)
      Object.assign(second.job,{ rows, costCents, job:'second-owner', draft:'other-draft' })
      await second.app.request(examples[2],'other-key')
      for (let i = 0; i <= limit; ++i) {
        Object.assign(t.job,{ job:'job-' + i, draft:'draft-' + i, attempt:'try-' + i })
        assert.equal(await t.restart().submit(),i < limit ? 'simulated' : 'held')
      }
      assert.equal(await second.restart().submit(),'held')
      assert.equal(second.counts().checks,0)
      assert.equal(t.counts().handoffs,limit)
    }
  })

  it('shares the original draft and unresolved budget across CASS and NCOALink without sharing approval', async () => {
    const t = rehearsal()
    await t.link()
    const ids = Array.from({length:t.job.rows},(_,i)=>'row-'+i)
    const ordinary:YlsPafJob = {...t.job,service:'cass',draft:'draft-cass',job:'cass-job',attempt:'cass-try'}
    const cass = new LocalCassSimulation({ledger:t.ledger,current:()=>ordinary,selected:()=>ids})
    assert(cass.start())
    assert.equal(await t.app.submit(),'held')
    assert.equal(t.app.reconcile(ordinary.job,100),'held')
    assert.equal(t.checks.length,0)
    assert(cass.reconcile(0,'cancelled'))
    const draft = t.job.draft
    t.job.draft = ordinary.draft.toUpperCase()
    assert.equal(await t.app.submit(),'held')
    t.job.draft = draft
    assert.equal(await t.restart().submit(),'simulated')
    assert.equal(t.checks.length,1)
    Object.assign(ordinary,{job:'new-cass',attempt:'next-cass',draft})
    assert(!cass.start())
    ordinary.draft = 'other-draft'
    assert(cass.start())
    const summary = readPafLedger(t.ledger,[t.job.team,t.job.supplier,t.job.ownerRef]).billing.summary()
    assert.equal(summary.reservations,3)
    assert.equal(summary.settlements,1)
    assert.equal(summary.spentCents,300)
    assert(summary.unresolved)
  })

  it('never reassigns a single receipt across CASS and NCOALink, in either order', async () => {
    for (const cassFirst of [true,false]) {
      const t = rehearsal()
      await t.link()
      const guid = randomUUID()
      t.config.receipt = async () => ({confirmed:true,guid})
      const ordinary:YlsPafJob = {...t.job,service:'cass',job:'other',draft:'other',attempt:'other'}
      const ids = Array.from({length:ordinary.rows},(_,i)=>'ref-'+i)
      const cass = new LocalCassSimulation({ledger:t.ledger,current:()=>ordinary,selected:()=>ids})
      if (cassFirst) {
        assert(cass.start() && cass.uploaded(guid) && cass.claimProcessing(guid) && cass.confirm(guid))
        assert(cass.claimDownload(guid) && cass.save(guid,ids) && cass.finish(guid))
        assert.equal(await t.app.submit(),'uncertain')
      } else {
        assert.equal(await t.app.submit(),'simulated')
        assert(cass.start())
        assert(!cass.uploaded(guid.toUpperCase()))
      }
      const totals = readPafLedger(t.ledger,[t.job.team,t.job.supplier,t.job.ownerRef]).billing.summary()
      assert.equal(totals.reservations,2)
      assert.equal(totals.spentCents,200)
      assert.equal(totals.settlements,1)
      assert(totals.unresolved)
    }
  })

  it('holds a changed selection after a lost response until the original can be reconciled', async () => {
    const t = rehearsal()
    await t.link()
    t.config.receipt = async () => 'unknown'
    assert.equal(await t.app.submit(),'uncertain')
    const original = t.job.selection
    t.job.selection = 'different-rows'
    assert.equal(t.restart().reconcile(t.job.job,100),'held')
    t.job.selection = original
    assert.equal(t.restart().reconcile(t.job.job,100),'reconciled')
    assert.equal(await t.app.submit(),'held')
    assert.equal(t.checks.length,1)
  })

  it('rejects bad status, wrong reference, missing expiry, older revision, withdrawal and invalid ID', async () => {
    const t = rehearsal()
    await t.link()
    const verified = { ...t.view }
    await t.app.status()
    const changes:Partial<PafView>[] = [
      { ref:randomUUID() }, { revision:1 }, { verifiedAt:null }, { expiresAt:null }, { expiresAt:now },
      { verifiedAt:'2026-12-19T08:11:00.000Z' }, { status:'needs_details' }, { status:'pending' },
      { status:'review' }, { status:'revoked' }, { status:'expired' }, { nextAction:pafId },
    ]
    for (const change of changes) {
      Object.assign(t.view,verified,change)
      assert.equal(await t.app.submit(),'held')
    }
    assert.equal(t.checks.length,0)
    Object.assign(t.view,verified)
    t.client.verify = async () => ({ decision:'allow', revision:1, pafId })
    assert.equal(await t.app.submit(),'held')
    t.client.verify = async () => ({ decision:'allow', revision:2, pafId:'transaction' })
    assert.equal(await t.app.submit(),'held')
    t.client.verify = async () => { throw Error('withdrawn') }
    assert.equal(await t.app.submit(),'held')
    t.client.status = async () => { throw Error(pafId) }
    await assert.rejects(t.app.status(),/^Error: YLS verification required\.$/)
    assert.equal(await t.app.submit(),'held')
    assert.equal(t.counts().handoffs,0)
  })

  it('discards the decision on a concurrent change to authority, time, billing, job or selection', async () => {
    for (const field of ['time','rights','team','draft','selection','billing','revision']) {
      const t = rehearsal()
      await t.link()
      const allow = t.client.verify
      t.client.verify = async input => {
        if (field === 'time') t.config.now = () => new Date(t.view.expiresAt!)
        if (field === 'rights') t.job.mailingRights = false
        if (field === 'team') t.job.actorTeam = 'team-b'
        if (field === 'draft') t.job.draft = 'draft-b'
        if (field === 'selection') t.job.selection = 'selection-b'
        if (field === 'billing') t.job.billingApproved = false
        if (field === 'revision') { t.view.revision++; await t.app.status() }
        return allow(input)
      }
      assert.equal(await t.app.submit(),'held')
      assert.equal(t.counts().handoffs,0)
    }
  })

  it('blocks a disconnect immediately, across an outage and restart, until and after acknowledgment', async () => {
    const t = rehearsal()
    await t.link()
    const keys:string[] = []
    const acknowledge = t.client.revoke
    t.client.revoke = async ({key}) => { keys.push(key); throw Error('offline') }
    const allow = t.client.verify
    t.client.verify = async input => {
      assert.equal(await t.app.revoke(),'pending')
      return allow(input)
    }
    assert.equal(await t.app.submit(),'held')
    const restored = t.restart()
    assert.equal(await restored.submit(),'held')
    await assert.rejects(restored.status())
    await assert.rejects(t.link)
    t.client.revoke = async input => { keys.push(input.key); return acknowledge(input) }
    assert.equal(await restored.revoke(),'revoked')
    assert.equal(await t.restart().revoke(),'revoked')
    assert.equal(await t.app.submit(),'held')
    assert.deepEqual(keys,[keys[0],keys[0]])
    assert.equal(t.counts().handoffs,0)
  })

  it('retains a denial if a late first intake arrives after the disconnect', async () => {
    const t = rehearsal()
    const pending = t.client.request
    t.client.request = async input => {
      assert.equal(await t.restart().revoke(),'pending')
      return pending(input)
    }
    await assert.rejects(t.link)
    assert.equal(await t.restart().submit(),'held')
    assert.equal(await t.restart().revoke(),'revoked')
    assert.equal(t.counts().handoffs,0)
  })

  it('keeps an unrelated owner independent and ignores a mismatched disconnect acknowledgment', async () => {
    const t = rehearsal()
    await t.link()
    const second = rehearsal(fictionalYlsJob('owner-b'),t.ledger)
    await second.app.request(examples[2],'second-key')
    t.client.revoke = async () => ({ ...t.view, ref:second.view.ref, status:'revoked' })
    assert.equal(await t.app.revoke(),'pending')
    assert.equal(await t.restart().submit(),'held')
    assert.equal(await second.restart().submit(),'simulated')
  })

  it('preserves uncertain handoffs, requires the original job and never restores the draft allowance', async () => {
    const t = rehearsal()
    await t.link()
    t.config.receipt = async () => { throw Error('receipt interrupted') }
    assert.equal(await t.app.submit(),'uncertain')
    assert.equal(await t.restart().submit(),'held')
    assert.equal(t.app.reconcile('other',100),'held')
    assert.equal(t.app.reconcile(t.job.job,Number.MAX_SAFE_INTEGER),'held')
    const other = rehearsal(fictionalYlsJob('owner-b'),t.ledger)
    assert.equal(other.app.reconcile(t.job.job,100),'held')
    assert.equal(t.restart().reconcile(t.job.job,100),'reconciled')
    assert.equal(t.restart().reconcile(t.job.job,100),'held')
    t.job.job = 'job-retry'
    assert.equal(await t.app.submit(),'held')
    assert.equal(t.checks.length,1)
  })

  it('requires reconciliation if access is withdrawn during a possible handoff', async () => {
    const t = rehearsal()
    await t.link()
    t.config.receipt = async () => {
      assert.equal(await t.restart().submit(),'held')
      assert.equal(await t.app.revoke(),'revoked')
      return 'confirmed'
    }
    assert.equal(await t.app.submit(),'uncertain')
    assert.equal(t.app.reconcile(t.job.job,100),'reconciled')
    assert.equal(await t.restart().submit(),'held')
  })

  it('treats a central withdrawal or an unreachable registry at receipt time as uncertain', async () => {
    for (const outage of [true,false]) {
      const t = rehearsal()
      await t.link()
      t.config.receipt = async () => {
        if (outage) t.client.status = async () => { throw Error('offline') }
        else Object.assign(t.view,{ status:'revoked', revision:3 })
        return 'confirmed'
      }
      assert.equal(await t.app.submit(),'uncertain')
      assert.equal(await t.restart().submit(),'held')
      assert.equal(t.app.reconcile(t.job.job,100),'reconciled')
      assert.equal(t.checks.length,1)
    }
  })

  it('permits one simulated handoff across workers and holds a damaged journal', async () => {
    const t = rehearsal()
    await t.link()
    const outcomes = await Promise.all([t.app.submit(),t.restart().submit()])
    assert.deepEqual(outcomes.sort(),['held','simulated'])
    assert.equal(t.counts().handoffs,1)
    writeFileSync(join(t.ledger,'partial.json'),'{',{flag:'wx'})
    assert.equal(await t.restart().submit(),'held')
    await assert.rejects(t.app.status())
  })

  it('holds an older pre-disconnect snapshot after an offline revocation until the missing record is restored', async () => {
    const t = rehearsal()
    await t.link()
    await t.app.status()
    const original = readdirSync(t.ledger)
    const online = t.client.revoke
    t.client.revoke = async () => { throw Error('offline') }
    assert.equal(await t.app.revoke(),'pending')

    // Only move the generated last segment, leaving a valid pre-disconnect prefix.
    const last = join(t.ledger,readdirSync(t.ledger).sort().at(-1)!)
    const saved = t.ledger + '.disconnect-backup'
    renameSync(last,saved)
    assert.deepEqual(readdirSync(t.ledger),original)
    t.client.revoke = online
    t.job.reconciled = true
    const before = t.counts()
    assert.equal(await t.restart().submit(),'held')
    await assert.rejects(t.restart().status())
    await assert.rejects(t.link)
    assert.equal(await t.restart().revoke(),'held')
    assert.deepEqual(t.counts(),before)

    // Manual recovery restores the actual denial, never reauthorizes the old link.
    renameSync(saved,last)
    assert.equal(await t.restart().submit(),'held')
    assert.equal(await t.restart().revoke(),'revoked')
    assert.equal(await t.restart().submit(),'held')
    assert.equal(t.counts().handoffs,0)
  })

  it('does not trust an empty register without its independently created checkpoint', async () => {
    const t = rehearsal()
    const anchor = join(t.ledger + '.checkpoints','00000000.json')
    renameSync(anchor,t.ledger + '.saved-checkpoint')
    await assert.rejects(t.link)
    assert.equal(await t.restart().submit(),'held')
    assert.deepEqual(t.counts(),{ requests:0, statuses:0, checks:0, handoffs:0 })
  })

  it('detects a different valid-looking tail at the same length and rejects stale writers', async () => {
    const t = rehearsal()
    const identity = [t.job.team,t.job.supplier,t.job.ownerRef]
    const first = readPafLedger(t.ledger,identity)
    const second = readPafLedger(t.ledger,identity)
    first.append({ type:'link', ref:t.view.ref, revision:1 })
    assert.throws(() => second.append({ type:'link', ref:t.view.ref, revision:2 }))
    assert.equal(readPafLedger(t.ledger,identity).revision,1)
    const tail = join(t.ledger,'00000001.json')
    const original = readFileSync(tail,'utf8')
    renameSync(tail,t.ledger + '.original-tail')
    writeFileSync(tail,original.replace(t.view.ref,randomUUID()),{ flag:'wx' })
    assert.equal(await t.restart().submit(),'held')
    await assert.rejects(t.restart().status())
    assert.equal(t.counts().statuses,0)
  })
})
