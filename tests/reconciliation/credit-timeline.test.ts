import { strict as assert } from 'node:assert'
import { mkdtempSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, it } from 'mocha'
import { z } from 'zod'
import { timelineResponse, type CreditTimeline } from '@/lib/reconciliation/credit-timeline'
import { projectCreditTimeline, readCreditTimeline } from '@/lib/reconciliation/credit-timeline-source'
import { CreditReviewRequired, registerPath, staffPath } from './credit-register'
import { secondReviewer } from './credit-recovery'
import { read } from './credit-resolution'
import { runStage } from './rollover-review'
import { newRoot } from './rollover-store'
import { exerciseSupplierCredit, reviewCreditHold } from './supplier-credit-review'
import original from './credit-evidence.json'
import fresh from './credit-recheck.json'

const utc = (time:number)=>new Date(time).toISOString()
const milestones = (timeline:CreditTimeline)=>timeline.events.map(({at,...event})=>{
  assert(Number.isFinite(Date.parse(at)))
  return event
})

describe('Read-only credit recovery history',()=>{
  let env:NodeJS.ProcessEnv
  beforeEach(()=>{env=process.env;process.env={...env,NODE_ENV:'test'}})
  afterEach(()=>{process.env=env})

  it('matches the verified two-reviewer exercise without exporting approvals or staff records',()=>{
    const root = newRoot()
    runStage(root,'december')
    runStage(root,'january')
    const acceptance = registerPath(root)
    const prior = readFileSync(join(acceptance,'ready'))
    const {summary} = exerciseSupplierCredit(root,'credit')
    const offline = mkdtempSync(join(tmpdir(),'yls-timeline-'))
    const files = ['accepted','consumed']
    for (const name of files) renameSync(join(acceptance,name),join(offline,name))
    writeFileSync(join(acceptance,'ready'),prior,{flag:'wx',mode:0o600})
    assert.throws(()=>exerciseSupplierCredit(root,'credit'),CreditReviewRequired)
    renameSync(join(acceptance,'ready'),join(offline,'ready'))
    for (const name of files) renameSync(join(offline,name),join(acceptance,name))
    const review = reviewCreditHold(root)
    const receivedAt = new Date().toISOString()
    assert.equal(review.interrupt(),'interrupted')
    assert.throws(()=>exerciseSupplierCredit(root,'credit-replay'),CreditReviewRequired)
    const staff = staffPath(root)
    const first = z.object({body:z.object({reviewer:z.string()})}).parse(read(staff,'issued'))
    const spent = z.object({at:z.number()}).parse(read(staff,'spent'))
    const stop = z.object({stoppedAt:z.number()}).parse(read(staff,'route'))
    const facts = {
      credit:summary.credit,receipt:summary.receipt,heldClaim:summary.blocked[0],
      creditCents:summary.creditedCents,postings:original.postingCount,customerDeltaCents:summary.customerDeltaCents,
      original:{reference:original.evidence,receivedAt},
      first:{reviewer:first.body.reviewer,spentAt:utc(spent.at)},stoppedAt:utc(stop.stoppedAt),
    }
    const project = (recovery:object)=>projectCreditTimeline({...facts,recovery})
    const interrupted = project({stage:'interrupted'})
    assert.deepEqual(interrupted.events.map(event=>event.at),[receivedAt,utc(spent.at),utc(stop.stoppedAt)])
    assert.equal(interrupted.events.at(-1)?.kind,'interruption')
    const response = review.recheck(fresh)
    const updated = {reference:fresh.evidence,supersedes:fresh.supersedes,checkedAt:utc(response.checkedAt)}
    const rechecked = project({stage:'rechecked',...updated})
    const approval = review.issueAgain(secondReviewer,response)
    const decision = {...updated,reviewer:approval.reviewer,approvedAt:utc(approval.issuedAt)}
    const approved = project({stage:'approved',...decision})
    assert.equal(approved.events.at(-1)?.kind,'second-approval')
    assert.throws(()=>project({stage:'confirmed',...decision}))
    assert.throws(()=>project({stage:'approved',...decision,reviewer:first.body.reviewer}))
    assert.throws(()=>project({stage:'rechecked',...updated,reference:original.evidence}))
    assert.throws(()=>project({stage:'approved',...decision,seal:'private'}))
    assert.throws(()=>project({stage:'confirmed',...decision,confirmedAt:utc(response.checkedAt+300000)}))
    assert.throws(()=>exerciseSupplierCredit(root,'credit'),CreditReviewRequired)
    assert.equal(review.recover(secondReviewer,response,approval),'confirmed-existing')
    const confirmed = z.object({at:z.number()}).parse(read(staff,'recovery-spent'))
    assert(read(staff+'.second','confirmed'))
    assert.deepEqual(exerciseSupplierCredit(root,'credit-replay'),{recorded:false,summary})
    const completed = project({stage:'confirmed',...decision,confirmedAt:utc(confirmed.at)})
    assert.deepEqual(interrupted.events,completed.events.slice(0,3))
    assert.deepEqual(rechecked.events,completed.events.slice(0,4))
    assert.deepEqual(approved.events,completed.events.slice(0,5))
    assert.deepEqual(completed.events.slice(3).map(event=>event.at),
      [utc(response.checkedAt),utc(approval.issuedAt),utc(confirmed.at)])
    const {timeline} = timelineResponse.parse({timeline:readCreditTimeline()})
    assert(timeline)
    assert.equal(timeline.credit,summary.credit)
    assert.equal(timeline.receipt,summary.receipt)
    assert.equal(timeline.creditCents,summary.creditedCents)
    assert.equal(timeline.postings,fresh.postingCount)
    assert.equal(timeline.customerDeltaCents,summary.customerDeltaCents)
    assert.deepEqual([timeline.heldClaim],summary.blocked)
    assert.deepEqual(milestones(timeline),milestones(completed))
    assert.deepEqual(milestones(timeline),[
      {kind:'evidence',reference:original.evidence},{kind:'first-approval',reviewer:1},
      {kind:'interruption'},{kind:'fresh-evidence',reference:fresh.evidence,supersedes:fresh.supersedes},
      {kind:'second-approval',reviewer:2},{kind:'confirmation'},
    ])
    const text = JSON.stringify([timeline,interrupted,rechecked,approved,completed])
    for (const privateValue of [approval.id,approval.seal,response.id,response.seal,
      first.body.reviewer,approval.reviewer,root,staff]) {
      assert(!text.includes(privateValue))
    }
    assert.deepEqual(readCreditTimeline(),timeline)
    assert.deepEqual(exerciseSupplierCredit(root,'credit'),{recorded:false,summary})
  })

  it('accepts valid prefixes and rejects reordered, incomplete or private entries',()=>{
    const data = readCreditTimeline()
    assert(data)
    for (let count=1;count<=6;count++) {
      timelineResponse.parse({timeline:{...data,events:data.events.slice(0,count)}})
    }
    const invalid = (change:object)=>assert(!timelineResponse.safeParse({timeline:{...data,...change}}).success)
    invalid({events:[]})
    invalid({postings:2})
    invalid({customerDeltaCents:100})
    invalid({events:data.events.slice().reverse()})
    invalid({events:data.events.filter(event=>event.kind!=='interruption')})
    invalid({events:data.events.map(entry=>({...entry,signature:'private'}))})
    for (const [kind,change] of [
      ['fresh-evidence',{supersedes:'SIM-EVIDENCE-999'}],
      ['fresh-evidence',{reference:original.evidence}],
      ['second-approval',{reviewer:1}],
      ['confirmation',{at:'2026-01-01T00:00:00Z'}],
    ] as const) invalid({events:data.events.map(entry=>entry.kind===kind?{...entry,...change}:entry)})
    process.env = {...env,NODE_ENV:'production'}
    assert.throws(readCreditTimeline)
  })
})
