import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { describe, it } from 'mocha'
import { approvedSelection, type MailingSnapshot } from '@/lib/orders/mailing-validation'
import { estimateValidationCents } from '@/lib/orders/pilot-validation'
import { day, epoch, scenario } from './validation-fixture'

const held = {outcome:'hold',fresh:0,reused:0}
const stages = ['intake','checkout','retry','release'] as const
const reuse = (reused:number)=>({outcome:'reuse',fresh:0,reused})
const fresh = (reused:number, count:number)=>({outcome:'fresh',fresh:count,reused})
type Scenario = ReturnType<typeof scenario>

function noSpend(t:Scenario) {
  const summary = t.summary()
  assert.equal(summary.reservations,0)
  assert.equal(summary.attempts,0)
  assert.equal(summary.spentCents,0)
  assert.equal(summary.creditCents,0)
  assert.equal(summary.feeCents,0)
}

function complete(t:Scenario,ids:string[]) {
  const guid = randomUUID()
  assert(t.open().uploaded(guid))
  assert(t.open().claimProcessing(guid))
  assert(t.open().confirm(guid))
  assert(t.open().claimDownload(guid))
  assert(!t.open().save(guid,ids.slice(1)))
  assert(!t.open().save(guid,[...ids,'extra']))
  assert(t.open().save(guid,ids.slice().reverse()))
  assert(t.open().finish(guid))
  assert(!t.open().finish(guid))
}

describe('Duplicate validation prevention for YLS mailings',()=>{
  for (const count of [1,2,10,1000]) it('accepts exactly '+count+' covered recipients without spending',()=>{
    const t = scenario(count)
    for (const stage of stages) assert.deepEqual(t.open().check(stage),reuse(count))
    t.approve(t.data.rows.map(row=>row.ref))
    assert.deepEqual(t.open().start(),reuse(count))
    noSpend(t)
  })

  it('keeps YLS-native original evidence independent of Tessaras and PAF',()=>{
    const t = scenario(0,1)
    assert.deepEqual(t.open().check('intake'),{outcome:'hold',fresh:1,reused:0})
    t.approve()
    assert.deepEqual(t.open().start(),held)
    t.data.originals = [t.original(0)]
    for (const stage of stages) assert.deepEqual(t.open().check(stage),reuse(1))
    assert.deepEqual(t.open().start(),reuse(1))
    noSpend(t)
  })

  it('combines matching evidence once, regardless of whether both apps know the result',()=>{
    const t = scenario(2,3)
    t.data.originals = [t.original(0),t.original(2)]
    assert.deepEqual(t.open().check('checkout'),reuse(3))
    t.data.originals.push(t.original(2))
    assert.deepEqual(t.open().check('checkout'),held)
    noSpend(t)
  })

  for (const [name,mutate] of Object.entries({
    'scope':(x:MailingSnapshot)=>{ x.job.actorTeam = 'other' },
    'owner':(x:MailingSnapshot)=>{ x.job.authorizedOwner = 'other' },
    'list team':(x:MailingSnapshot)=>{ x.job.listTeam = 'other' },
    'list owner':(x:MailingSnapshot)=>{ x.job.listOwner = 'other' },
    'list revision':(x:MailingSnapshot)=>{ x.job.listRevision++ },
    'actor':(x:MailingSnapshot)=>{ x.job.actor = null },
    'permission':(x:MailingSnapshot)=>{ x.job.authorized = false },
    'mail rights':(x:MailingSnapshot)=>{ x.job.mailingRights = false },
    'provider rights':(x:MailingSnapshot)=>{ x.providerRights = false },
    'revocation':(x:MailingSnapshot)=>{ x.linkActive = false },
    'exclusions':(x:MailingSnapshot)=>{ x.rows[0].excluded = true },
    'rental':(x:MailingSnapshot)=>{ x.job.source = 'melissa' },
    'change-of-address service':(x:MailingSnapshot)=>{ x.job.service = 'ncoalink' },
    'standalone':(x:MailingSnapshot)=>{ x.job.standalone = true },
    'fake batch':(x:MailingSnapshot)=>{ x.job.genuine = false },
    'uncertain prior':(x:MailingSnapshot)=>{ x.job.reconciled = false },
    'unknown history':(x:MailingSnapshot)=>{ Object.assign(x,{historyComplete:false}) },
    'same count changed unit':(x:MailingSnapshot)=>{ x.rows[0].address_line_2 = 'Suite 7' },
    'silent zip change':(x:MailingSnapshot)=>{ x.rows[0].zip = '02108-4321' },
    'current address revision':(x:MailingSnapshot)=>{ x.rows[0].revision++ },
    'mail date':(x:MailingSnapshot)=>{ x.mailAt += 100 },
    'untrusted paid flag':(x:MailingSnapshot)=>{ Object.assign(x,{paid:true}) },
  })) it('rejects '+name+' at order boundaries and before a new request',()=>{
    const t = scenario(2,12)
    t.approve()
    const app = t.open()
    assert.deepEqual(app.check('intake'),{outcome:'hold',fresh:10,reused:2})
    mutate(t.data)
    for (const stage of stages) assert.deepEqual(app.check(stage),held)
    assert.deepEqual(app.start(),held)
    noSpend(t)
  })

  it('a new local approval cannot remap a signed row to a different suite or revision',()=>{
    const t = scenario(2,12)
    t.approve()
    t.data.rows[0].address_line_2 = 'Suite 7'
    t.job.selection = approvedSelection(t.data)
    assert.deepEqual(t.open().start(),held)
    t.data.rows[0] = {...t.data.linked[0],revision:3}
    t.job.selection = approvedSelection(t.data)
    assert.deepEqual(t.open().check('retry'),held)
    noSpend(t)
  })

  it('holds duplicates even with new ids, spelling changes or postal extensions',()=>{
    const t = scenario(0,10)
    t.approve()
    t.data.rows[1].address_line_1 = '100 FICTIONAL ST.'
    t.data.rows[1].zip = '02108-4444'
    t.job.selection = approvedSelection(t.data)
    assert.deepEqual(t.open().start(),held)
    t.data.rows[1].address_line_1 = '101 Fictional Street'
    t.data.rows[1].ref = t.data.rows[0].ref
    t.job.selection = approvedSelection(t.data)
    assert.deepEqual(t.open().start(),held)
    noSpend(t)
  })

  it('rejects expired, contradictory or copied native records even with a signed coverage claim',()=>{
    const t = scenario(1)
    for (const change of [
      {validatedAt:t.data.mailAt-day},{validatedAt:epoch+1},{validUntil:t.data.mailAt},
      {service:'NCOALink'},{team:'team-b'},{supplier:'supplier-b'},{owner:'owner-b'},
      {reviewed:false},{original:false},{verdict:'unconfirmed'},{source:'melissa'},
      {row:{...t.data.rows[0],revision:8}},{row:{...t.data.rows[0],zip:'02108-0005'}},
    ]) {
      t.data.originals = [Object.assign(t.original(0),change)]
      assert.deepEqual(t.open().check('checkout'),held)
      assert.deepEqual(t.open().start(),held)
    }
    noSpend(t)
  })

  it('requires a fresh challenge at each boundary and rejects an expired mailing date',()=>{
    const t = scenario(2)
    const issue = t.partner.statement
    let replay:unknown
    t.partner.statement = challenge=>replay ??= issue(challenge)
    assert.deepEqual(t.open().check('intake'),reuse(2))
    assert.deepEqual(t.open().check('checkout'),held)
    t.partner.statement = issue
    t.clock.now = t.data.mailAt+1
    assert.deepEqual(t.open().check('release'),held)
    noSpend(t)
  })

  it('denies a lost reply or revocation while obtaining evidence without trying a fresh upload',()=>{
    const t = scenario(2,12)
    t.approve()
    const issue = t.partner.statement
    t.partner.statement = ()=>{throw Error('simulated outage')}
    assert.deepEqual(t.open().start(),held)
    t.partner.statement = challenge=>{
      t.data.linkActive = false
      return issue(challenge)
    }
    assert.deepEqual(t.open().start(),held)
    noSpend(t)
  })

  it('requires the exact uncovered selection and amount before a single fresh claim',()=>{
    const t = scenario(3,14)
    t.data.originals = [t.original(3)]
    const ids = t.data.rows.slice(4).map(r=>r.ref)
    assert.deepEqual(t.open().check('intake'),{outcome:'hold',fresh:10,reused:4})
    assert.deepEqual(t.open().start(),held)
    t.approve()
    assert.deepEqual(t.open().start(),held)
    t.approve(ids)
    t.job.costCents++
    assert.deepEqual(t.open().start(),held)
    noSpend(t)
    t.approve(ids)
    assert.deepEqual(t.open().start(),fresh(4,10))
    assert.deepEqual(t.open().start(),held)
    complete(t,ids)
    assert.deepEqual(t.open().start(),held)
    // A paid receipt is not an address result. Hold until confirmed originals exist.
    assert.deepEqual(t.open().check('checkout'),{outcome:'hold',fresh:10,reused:4})
    t.data.originals = t.data.rows.slice(3).map((_,i)=>t.original(i+3))
    assert.deepEqual(t.open().check('checkout'),reuse(14))
    assert.deepEqual(t.open().check('release'),reuse(14))
    assert.deepEqual(t.open().start(),reuse(14))
    const summary = t.summary()
    assert.equal(summary.reservations,1)
    assert.equal(summary.processingClaims,1)
    assert.equal(summary.downloadClaims,1)
    assert.equal(summary.settlements,1)
    assert.equal(summary.spentCents,estimateValidationCents(10))
    assert.equal(summary.creditCents+summary.feeCents,0)
  })

  it('holds an unresolved submission across restart and rechecks the owner before processing',()=>{
    const t = scenario(1,11)
    const guid = randomUUID()
    t.approve()
    assert.deepEqual(t.open().start(),fresh(1,10))
    assert.deepEqual(t.open().check('retry'),held)
    assert.deepEqual(t.open().start(),held)
    assert(t.open().uploaded(guid))
    t.job.authorized = false
    assert(!t.open().claimProcessing(guid))
    t.job.authorized = true
    t.partner.statement = ()=>null
    assert(!t.open().claimProcessing(guid))
    assert.equal(t.summary().processingClaims,0)
    assert.equal(t.summary().reservations,1)
    assert(t.summary().unresolved)
  })

  it('requires both a signed no-coverage result and explicit approval of the full linked selection',()=>{
    const t = scenario(0,10,undefined,true)
    const issue = t.partner.statement
    assert.deepEqual(t.open().check('intake'),{outcome:'hold',fresh:10,reused:0})
    assert.deepEqual(t.open().start(),held)
    t.approve()
    t.partner.statement = ()=>null
    assert.deepEqual(t.open().start(),held)
    t.partner.statement = issue
    const removed = t.proof.selection.pop()!
    assert.deepEqual(t.open().start(),held)
    noSpend(t)
    t.proof.selection.push(removed)
    assert.deepEqual(t.open().start(),fresh(0,10))
    complete(t,t.data.approvedFresh)
    assert.equal(t.summary().settlements,1)
    assert.deepEqual(t.open().start(),held)
  })

  it('does not inflate one uncovered address into a batch or override a margin hold',()=>{
    for (const count of [1,2]) {
      const t = scenario(2,2+count)
      t.approve()
      assert.deepEqual(t.open().start(),held)
      noSpend(t)
    }
  })

  it('calculates the original header cost only on uncovered addresses',()=>{
    for (const count of [198,199,200,999]) {
      const t = scenario(1,count+1)
      t.approve()
      assert.deepEqual(t.open().start(),fresh(1,count))
      assert.equal(t.summary().spentCents,estimateValidationCents(count))
    }
  })

  it('uses one original reservation for competing workers on a YLS-only mailing',async()=>{
    const t = scenario(0,10)
    t.approve()
    const workers = Array.from({length:3},()=>t.open())
    const outcomes = await Promise.all(workers.map(worker=>Promise.resolve().then(()=>worker.start())))
    assert.equal(outcomes.filter(x=>x.outcome==='fresh').length,1)
    complete(t,t.data.approvedFresh)
    t.job.job = 'another-job'
    t.job.attempt = 'new-key'
    assert.deepEqual(t.open().start(),held)
    assert.equal(t.summary().reservations,1)
    assert.equal(t.summary().settlements,1)
  })
})
