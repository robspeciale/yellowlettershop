import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, it } from 'mocha'
import { batchTimelineResponse, type BatchTimeline } from '@/lib/reconciliation/batch-timeline'
import { projectBatchTimeline, readBatchTimeline } from '@/lib/reconciliation/batch-timeline-source'
import { BatchReviewRequired, checkpointPath, reservationBook, retryReservation, reviewBatchHold, staffA } from '../orders/smart-reservation'
import { beforeBatchReservation } from '../orders/smart-reservation-backup'
import { exerciseConfirmation } from '../orders/smart-reservation-app'
import { batchReviewer as first, secondBatchReviewer as second } from '../orders/smart-reservation-resolution'

const utc=(at:number)=>new Date(at).toISOString()
const body=(dir:string,file:string)=>JSON.parse(readFileSync(join(dir,file),'utf8')).body

describe('Batch reservation recovery history',function(){
  this.timeout(60_000)
  let env:NodeJS.ProcessEnv
  beforeEach(()=>{env=process.env;process.env={...env,NODE_ENV:'test'}})
  afterEach(()=>{process.env=env})

  it('matches the interrupted rehearsal and emits no private records or mutable identifiers',()=>{
    const {root,intent,restoreBoth}=beforeBatchReservation()
    const original=exerciseConfirmation(root,'batch-save')
    const {returnCopy,unchanged}=restoreBoth()
    assert.throws(()=>reservationBook(root,staffA),BatchReviewRequired)
    returnCopy('app')
    returnCopy('acceptance')
    const review=reviewBatchHold(root)
    const evidence=review.evidence(first)
    const approval=review.issue(first,evidence)
    review.interrupt(first,evidence,approval)
    const desk=checkpointPath(root)+'.staff-0001-1'
    const next=desk+'.second'
    const spent=body(desk,'spent')
    const facts={
      quantities:evidence.body.ids.map(name=>Number(name.replace('SIM-',''))).sort((a,b)=>a-b),
      reservations:1,heldAt:utc(body(desk,'hold').openedAt),checkedAt:utc(spent.evidence.body.observedAt),
      reviewer:spent.approval.body.reviewer,spentAt:utc(spent.spentAt),stoppedAt:utc(body(next,'stop').at),
    }
    const project=(recovery:object)=>projectBatchTimeline({...facts,recovery})
    const interrupted=project({stage:'interrupted'})
    const recovery=reviewBatchHold(root).recovery
    const fresh=recovery.evidence(second)
    const update={checkedAt:utc(fresh.body.observedAt)}
    const rechecked=project({stage:'rechecked',...update})
    const replacement=recovery.issue(second,fresh)
    assert.throws(()=>retryReservation(root,staffA,intent),BatchReviewRequired)
    assert.equal(recovery.confirm(second,fresh,replacement),'confirmed-existing')
    assert.deepEqual(retryReservation(root,staffA,intent),original)
    assert.equal(reservationBook(root,staffA).entries.length,facts.reservations)
    const used=body(next,'spent')
    const verified={...update,reviewer:used.approval.body.reviewer,spentAt:utc(used.spentAt)}
    const pending=project({stage:'pending',...verified})
    const complete=project({stage:'confirmed',...verified,confirmedAt:utc(body(next,'confirmed').confirmedAt)})
    assert.deepEqual(interrupted.events,complete.events.slice(0,4))
    assert.deepEqual(rechecked.events,complete.events.slice(0,5))
    assert.deepEqual(pending.events,complete.events.slice(0,6))
    assert.deepEqual(complete.events.map(row=>row.kind),[
      'hold','evidence','first-approval','interruption','fresh-evidence','second-approval','confirmation',
    ])
    const stopped=project({stage:'stopped',...verified,stoppedAt:verified.spentAt})
    assert.equal(stopped.events.at(-1)?.kind,'second-interruption')
    assert.throws(()=>project({stage:'confirmed',...verified,reviewer:facts.reviewer,confirmedAt:verified.spentAt}))
    assert.throws(()=>project({stage:'interrupted',seal:'private'}))
    const display=readBatchTimeline()
    assert(display)
    // Display times are illustrative, all other milestones match the verified rehearsal.
    const milestones=(t:BatchTimeline)=>({...t,events:t.events.map(({at,...event})=>{
      assert(Number.isFinite(Date.parse(at)))
      return event
    })})
    assert.deepEqual(milestones(display),milestones(complete))
    const output=JSON.stringify([display,interrupted,rechecked,pending,stopped,complete])
    for(const value of [root,desk,approval.seal,replacement.seal,approval.body.id,replacement.body.id,
      evidence.body.hold,evidence.body.reservationId,evidence.body.operationId,fresh.body.id,...fresh.body.ids,
      facts.reviewer,verified.reviewer]) assert(!output.includes(value))
    assert(!/[a-f0-9]{64}|"(?:seal|pid|owner|key|snapshot|signature|email|customer)":/i.test(output))
    assert.deepEqual(readBatchTimeline(),display)
    unchanged()
  })

  it('rejects excess fields, skipped events, expired checks, reused evidence and wrong reviewers',()=>{
    const t=readBatchTimeline()
    assert(t)
    const invalid=(change:object)=>assert(!batchTimelineResponse().safeParse({timeline:{...t,...change}}).success)
    invalid({reservations:2})
    invalid({pieces:1419})
    invalid({owner:'private'})
    invalid({events:[]})
    invalid({events:t.events.filter(item=>item.kind!=='interruption')})
    invalid({events:[...t.events,t.events[6]]})
    for(const [pos,patch] of [[1,{seal:'private'}],[2,{at:'2027-01-22T15:08:00Z'}],[4,{reference:'SIM-CHECK-01'}],
      [4,{at:'2027-01-22T15:03:00Z'}],[5,{reviewer:1}],[6,{at:'invalid'}]] as const) {
      invalid({events:t.events.map((event,i)=>i===pos?{...event,...patch}:event)})
    }
    process.env={...env,NODE_ENV:'production'}
    assert.throws(()=>readBatchTimeline(),/Local history only/)
    assert.throws(()=>batchTimelineResponse(),/Local history only/)
  })
})
