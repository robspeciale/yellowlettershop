import { z } from 'zod'
import { redstoneTimelineResponse, type RedstoneTimeline } from './credit-timeline'
import { reviewEvents, reviewStages } from './credit-timeline-source'

const source=reviewStages('SIM-EVIDENCE-101','SIM-EVIDENCE-102',
  'SIM-REDSTONE-REVIEWER-02','SIM-REDSTONE-REVIEWER-03').extend({
  credit:z.literal('SIM-C18'),invoice:z.literal('SIM-I701'),receipt:z.literal('SIM-R701'),
  creditCents:z.literal(608),postings:z.literal(1),customerDeltaCents:z.literal(0),
})

export function projectRedstoneTimeline(value:unknown):RedstoneTimeline {
  const data=source.parse(value)
  const {credit,invoice,receipt,creditCents,postings,customerDeltaCents,recovery}=data
  const expired=(start:string,end:string,minutes:number)=>Date.parse(end)-Date.parse(start)>=minutes*60000
  if (expired(data.original.receivedAt,data.first.spentAt,5) ||
    (recovery.stage!=='interrupted' && expired(data.stoppedAt,recovery.checkedAt,15)) ||
    ('approvedAt' in recovery && (expired(data.stoppedAt,recovery.approvedAt,15) ||
      expired(recovery.checkedAt,recovery.approvedAt,5)))) {
    throw Error('Redstone review outside the simulated window.')
  }
  return redstoneTimelineResponse.shape.timeline.unwrap().parse({
    credit,invoice,receipt,creditCents,postings,customerDeltaCents,events:reviewEvents(data),
  })
}

// Illustrative UTC times and stable display references for the interrupted local exercise.
// Viewing the rehearsal never creates a case, runs a worker or reads an approval file.
export function readRedstoneTimeline():RedstoneTimeline|null {
  if (process.env.NODE_ENV!=='development' && process.env.NODE_ENV!=='test') {
    throw Error('Local history only.')
  }
  return projectRedstoneTimeline({
    credit:'SIM-C18',invoice:'SIM-I701',receipt:'SIM-R701',creditCents:608,postings:1,customerDeltaCents:0,
    original:{reference:'SIM-EVIDENCE-101',receivedAt:'2027-03-04T15:00:00Z'},
    first:{reviewer:'SIM-REDSTONE-REVIEWER-02',spentAt:'2027-03-04T15:01:00Z'},
    stoppedAt:'2027-03-04T15:01:02Z',
    recovery:{
      stage:'confirmed',reference:'SIM-EVIDENCE-102',supersedes:'SIM-EVIDENCE-101',
      checkedAt:'2027-03-04T15:05:00Z',reviewer:'SIM-REDSTONE-REVIEWER-03',
      approvedAt:'2027-03-04T15:06:00Z',confirmedAt:'2027-03-04T15:06:02Z',
    },
  })
}
