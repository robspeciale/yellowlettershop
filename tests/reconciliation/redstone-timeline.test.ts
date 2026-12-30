import { strict as assert } from 'node:assert'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { afterEach, beforeEach, describe, it } from 'mocha'
import { z } from 'zod'
import { redstoneTimelineResponse, timelineResponse } from '@/lib/reconciliation/credit-timeline'
import { projectRedstoneTimeline, readRedstoneTimeline } from '@/lib/reconciliation/redstone-timeline-source'
import { beforeLateCredit, snapshot } from './redstone-backup'
import { checkpointPath, exerciseRedstone, RedstoneCreditReviewRequired, reviewRedstoneHold, staffPath } from './redstone-credit'
import { secondRedstoneReviewer } from './redstone-credit-recovery'
import { stored } from './redstone-credit-resolution'

const utc=(at:number)=>new Date(at).toISOString()
const spend=z.object({body:z.object({at:z.number()})})
const originalReference='SIM-EVIDENCE-101'
const freshReference='SIM-EVIDENCE-102'

// A fresh process revalidates both staff decisions and the retained posting.
// Only the result code crosses the process boundary.
function verifyRestart(root:string) {
  const env:NodeJS.ProcessEnv={NODE_ENV:'test',REDSTONE_TIMELINE_CASE:basename(root)}
  for (const name of ['PATH','SystemRoot','TEMP','TMP','TMPDIR','WINDIR','SYSTEMDRIVE']) {
    if (process.env[name]) env[name]=process.env[name]
  }
  const child=spawnSync(process.execPath,['--require','./tests/setup/register.js',__filename],{
    cwd:join(__dirname,'../..'),env,windowsHide:true,timeout:60000,stdio:'ignore',
  })
  if (child.error) throw child.error
  assert(child.status===0 && child.signal===null,'Restart did not verify the completed Redstone review')
}

if (require.main===module) {
  const id=process.env.REDSTONE_TIMELINE_CASE
  assert(process.env.NODE_ENV==='test' && id && /^yls-redstone-[a-f0-9]{24}$/.test(id))
  const [result]=exerciseRedstone(join(tmpdir(),id),'redstone-read')
  assert(result.action==='read' && result.balance.lateCount===1 && result.balance.lateCents===608)
} else describe('Read-only Redstone recovery timeline',function(){
  this.timeout(150000)
  let env:NodeJS.ProcessEnv
  beforeEach(()=>{env=process.env;process.env={...env,NODE_ENV:'test'}})
  afterEach(()=>{process.env=env})

  it('matches the interrupted review, including the independent decision and restart-verified confirmation',()=>{
    const {root,original,register,restoreBoth}=beforeLateCredit()
    const [posted]=exerciseRedstone(root,'redstone-deliver')
    assert.equal(posted.action,'recorded')
    const restored=restoreBoth()
    assert.throws(()=>exerciseRedstone(root,'redstone-read'),RedstoneCreditReviewRequired)
    restored()
    restored.returnEvidence()
    const {recovery}=reviewRedstoneHold(root)
    assert.equal(recovery.interrupt(),'interrupted')
    const first=staffPath(root)
    const second=first+'.second'
    const prior=z.object({
      evidence:z.object({observedAt:z.number(),id:z.string().uuid()}),
      approval:z.object({body:z.object({reviewer:z.string(),request:z.string().uuid()})}),
    }).parse(stored(first,'issued'))
    const firstSpent=spend.parse(stored(first,'spent')).body.at
    const stop=z.object({body:z.object({stoppedAt:z.number()})}).parse(stored(second,'stop')).body.stoppedAt
    const fresh=recovery.evidence(secondRedstoneReviewer)
    assert(fresh.id!==prior.evidence.id && fresh.supersedes===prior.evidence.id)
    assert.equal(fresh.status,'applied')
    assert.equal(fresh.cents,posted.balance.lateCents)
    assert.equal(fresh.postingCount,posted.balance.lateCount)
    assert.deepEqual(posted.balance.charges,original.charges)
    const facts={
      credit:fresh.credit,invoice:fresh.invoice,receipt:fresh.postalReceipt,creditCents:fresh.cents,
      postings:fresh.postingCount,customerDeltaCents:posted.balance.revenueCents-original.revenueCents,
      original:{reference:originalReference,receivedAt:utc(prior.evidence.observedAt)},
      first:{reviewer:prior.approval.body.reviewer,spentAt:utc(firstSpent)},stoppedAt:utc(stop),
    }
    const project=(recovery:object)=>projectRedstoneTimeline({...facts,recovery})
    const interrupted=project({stage:'interrupted'})
    const update={reference:freshReference,supersedes:originalReference,checkedAt:utc(fresh.observedAt)}
    const rechecked=project({stage:'rechecked',...update})
    const approval=recovery.issue(secondRedstoneReviewer,fresh)
    const decision={...update,reviewer:approval.body.reviewer,approvedAt:utc(approval.body.issuedAt)}
    const approved=project({stage:'approved',...decision})
    assert.equal(approved.events.at(-1)?.kind,'second-approval')
    assert.throws(()=>exerciseRedstone(root,'redstone-read'),RedstoneCreditReviewRequired)
    assert.equal(recovery.confirm(secondRedstoneReviewer,fresh,approval),'confirmed-existing')
    const records=()=>[root,register,checkpointPath(root),first,second].map(snapshot)
    const saved=records()
    verifyRestart(root)
    const confirmedAt=spend.parse(stored(first,'recovery-spent')).body.at
    const completed=project({stage:'confirmed',...decision,confirmedAt:utc(confirmedAt)})
    assert.deepEqual(interrupted.events,completed.events.slice(0,3))
    assert.deepEqual(rechecked.events,completed.events.slice(0,4))
    assert.deepEqual(approved.events,completed.events.slice(0,5))
    assert.deepEqual(completed.events.map(event=>event.at),[
      prior.evidence.observedAt,firstSpent,stop,fresh.observedAt,approval.body.issuedAt,confirmedAt,
    ].map(utc))
    const display=readRedstoneTimeline()
    assert(display)
    // Dashboard dates are illustrative. Each fact and ordered milestone must match.
    const milestones=(data:typeof completed)=>({...data,events:data.events.map(({at,...event})=>{
      assert(Number.isFinite(Date.parse(at)))
      return event
    })})
    const output=JSON.stringify([display,interrupted,rechecked,approved,completed])
    for (const value of [root,first,prior.evidence.id,prior.approval.body.request,fresh.id,fresh.seal,
      approval.body.request,approval.seal,approval.body.reviewer,prior.approval.body.reviewer]) {
      assert(!output.includes(value),'Private review data reached the display')
    }
    assert(!/\b[a-f0-9]{64}\b|"(?:request|seal|key|pid|identity|signature|hold|heldClaim|actor|email|customer)":/i.test(output))
    assert.deepEqual(milestones(display),milestones(completed))
    assert.deepEqual(milestones(display).events,[
      {kind:'evidence',reference:originalReference},{kind:'first-approval',reviewer:1},
      {kind:'interruption'},{kind:'fresh-evidence',reference:freshReference,supersedes:originalReference},
      {kind:'second-approval',reviewer:2},{kind:'confirmation'},
    ])
    assert.deepEqual(readRedstoneTimeline(),display)
    assert(isDeepStrictEqual(records(),saved),'Rendering or restarting changed the credit or review history')
  })

  it('rejects conflicting supplier facts, stale or incomplete milestones, private fields and production reads',()=>{
    const time=Date.parse('2027-03-04T14:00:00Z')
    const valid={
      credit:'SIM-C18',invoice:'SIM-I701',receipt:'SIM-R701',creditCents:608,postings:1,customerDeltaCents:0,
      original:{reference:originalReference,receivedAt:utc(time-2000)},
      first:{reviewer:'SIM-REDSTONE-REVIEWER-02',spentAt:utc(time-1000)},stoppedAt:utc(time),
      recovery:{stage:'confirmed',reference:freshReference,supersedes:originalReference,
        checkedAt:utc(time+1000),reviewer:'SIM-REDSTONE-REVIEWER-03',approvedAt:utc(time+2000),confirmedAt:utc(time+3000)},
    }
    assert.equal(projectRedstoneTimeline(valid).events.length,6)
    const atFirstSpend=(age:number)=>projectRedstoneTimeline({...valid,
      original:{...valid.original,receivedAt:utc(time-1000-age)},recovery:{stage:'interrupted'},
    })
    assert.equal(atFirstSpend(299999).events.at(-1)?.kind,'interruption')
    assert.throws(()=>atFirstSpend(300000))
    const rechecked=(checkedAt:number)=>({
      stage:'rechecked',reference:freshReference,supersedes:originalReference,checkedAt:utc(time+checkedAt),
    })
    const atRecheck=(at:number)=>projectRedstoneTimeline({...valid,recovery:rechecked(at)})
    assert.equal(atRecheck(899999).events.at(-1)?.kind,'fresh-evidence')
    assert.throws(()=>atRecheck(900000))
    for (const [checkedAt,approvedAt,cutoff] of [[1000,2000,301000],[898000,899000,900000]]) {
      const atApproval=(at:number)=>projectRedstoneTimeline({...valid,recovery:{
        ...rechecked(checkedAt),stage:'approved',reviewer:valid.recovery.reviewer,approvedAt:utc(time+at),
      }})
      assert.equal(atApproval(cutoff-1).events.at(-1)?.kind,'second-approval')
      assert.throws(()=>atApproval(cutoff))
      const atBoundary=(end:number)=>projectRedstoneTimeline({...valid,recovery:{
        ...valid.recovery,checkedAt:utc(time+checkedAt),approvedAt:utc(time+approvedAt),confirmedAt:utc(time+end),
      }})
      assert.equal(atBoundary(cutoff-1).events.at(-1)?.kind,'confirmation')
      assert.throws(()=>atBoundary(cutoff))
    }
    for (const change of [{credit:'SIM-C19'},{invoice:'SIM-I702'},{receipt:'SIM-003'},{creditCents:609},
      {postings:2},{customerDeltaCents:608},{heldClaim:'T2'},{first:{...valid.first,seal:'private'}},
      {stoppedAt:utc(time-3000)},{original:{...valid.original,reference:freshReference}}]) {
      assert.throws(()=>projectRedstoneTimeline({...valid,...change}))
    }
    for (const change of [{reference:originalReference},{supersedes:freshReference},{approvedAt:undefined},
      {reviewer:valid.first.reviewer},{stage:'approved'},{confirmedAt:undefined},{checkedAt:utc(time-1)},
      {signature:'private'}]) {
      assert.throws(()=>projectRedstoneTimeline({...valid,recovery:{...valid.recovery,...change}}))
    }
    process.env={...env,NODE_ENV:'production'}
    assert.throws(readRedstoneTimeline)
  })

  it('does not accept AccuZIP identifiers, reordered events or staff metadata in a Redstone response',()=>{
    const timeline=readRedstoneTimeline()
    assert(timeline)
    assert(!timelineResponse.safeParse({timeline}).success)
    for (const length of [3,4,5,6]) {
      assert(redstoneTimelineResponse.safeParse({timeline:{...timeline,events:timeline.events.slice(0,length)}}).success)
    }
    for (const change of [
      {credit:'SIM-CN-001'},{receipt:'SIM-003'},{heldClaim:'T2'},{customerDeltaCents:1},{postings:2},
      {events:timeline.events.slice(0,2)},{events:timeline.events.slice().reverse()},
      {events:timeline.events.filter(event=>event.kind!=='interruption')},
      {events:timeline.events.map(event=>({...event,request:'private'}))},
      {events:timeline.events.map(event=>event.kind==='fresh-evidence'?{...event,supersedes:freshReference}:event)},
      {events:timeline.events.map(event=>event.kind==='second-approval'?{...event,reviewer:1}:event)},
    ]) assert(!redstoneTimelineResponse.safeParse({timeline:{...timeline,...change}}).success)
  })
})
