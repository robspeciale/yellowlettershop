import { z } from 'zod'
import { timelineResponse, type CreditEvent, type CreditTimeline } from './credit-timeline'

const at = z.string().datetime()
export function reviewStages(original:string,fresh:string,reviewer:string,independent:string) {
  const update = z.object({
    reference:z.literal(fresh),supersedes:z.literal(original),checkedAt:at,
  }).strict()
  const second = update.extend({reviewer:z.literal(independent),approvedAt:at})
  return z.object({
    original:z.object({reference:z.literal(original),receivedAt:at}).strict(),
    first:z.object({reviewer:z.literal(reviewer),spentAt:at}).strict(),
    stoppedAt:at,
    recovery:z.discriminatedUnion('stage',[
      z.object({stage:z.literal('interrupted')}).strict(),
      update.extend({stage:z.literal('rechecked')}),
      second.extend({stage:z.literal('approved')}),
      second.extend({stage:z.literal('confirmed'),confirmedAt:at}),
    ]),
  }).strict()
}

const snapshot = reviewStages('SIM-EVIDENCE-001','SIM-EVIDENCE-002','SIM-REVIEWER-02','SIM-REVIEWER-03').extend({
  credit:z.literal('SIM-CN-001'),receipt:z.literal('SIM-003'),heldClaim:z.literal('T2'),
  creditCents:z.literal(100),postings:z.literal(1),customerDeltaCents:z.literal(0),
}).strict()

// Only a verified milestone can add its event. Never forward a source object or
// treat the second approval alone as proof of a successful confirmation.
export function reviewEvents(data:z.infer<ReturnType<typeof reviewStages>>):CreditEvent[] {
  const {original,first,stoppedAt,recovery} = data
  const events:CreditEvent[] = [
    {kind:'evidence',at:original.receivedAt,reference:original.reference},
    {kind:'first-approval',at:first.spentAt,reviewer:1},
    {kind:'interruption',at:stoppedAt},
  ]
  if (recovery.stage!=='interrupted') {
    events.push({kind:'fresh-evidence',at:recovery.checkedAt,reference:recovery.reference,supersedes:recovery.supersedes})
    if (recovery.stage!=='rechecked') {
      events.push({kind:'second-approval',at:recovery.approvedAt,reviewer:2})
      if (recovery.stage==='confirmed') {
        const end = Date.parse(recovery.confirmedAt)
        if (end-Date.parse(stoppedAt)>=15*60_000 || end-Date.parse(recovery.checkedAt)>=5*60_000) {
          throw Error('Credit confirmation outside the simulated review window.')
        }
        events.push({kind:'confirmation',at:recovery.confirmedAt})
      }
    }
  }
  return events
}

export function projectCreditTimeline(value:unknown):CreditTimeline {
  const data = snapshot.parse(value)
  const events=reviewEvents(data)
  return timelineResponse.shape.timeline.unwrap().parse({
    credit:data.credit,receipt:data.receipt,heldClaim:data.heldClaim,creditCents:data.creditCents,
    postings:data.postings,customerDeltaCents:data.customerDeltaCents,events,
  })
}

// Server-side, fictional January replay. Times are illustrative UTC, independent of the
// machine clock. The exercise tests compare the displayed facts with the two-authority run.
// This reader has no access to approval files, customer data or the posting journal.
export function readCreditTimeline():CreditTimeline|null {
  if (process.env.NODE_ENV!=='development' && process.env.NODE_ENV!=='test') {
    throw new Error('Local history only.')
  }
  return projectCreditTimeline({
    credit:'SIM-CN-001',receipt:'SIM-003',heldClaim:'T2',creditCents:100,postings:1,customerDeltaCents:0,
    original:{reference:'SIM-EVIDENCE-001',receivedAt:'2027-01-31T14:00:00Z'},
    first:{reviewer:'SIM-REVIEWER-02',spentAt:'2027-01-31T14:02:00Z'},
    stoppedAt:'2027-01-31T14:02:04Z',
    recovery:{
      stage:'confirmed',reference:'SIM-EVIDENCE-002',supersedes:'SIM-EVIDENCE-001',
      checkedAt:'2027-01-31T14:08:00Z',reviewer:'SIM-REVIEWER-03',
      approvedAt:'2027-01-31T14:09:00Z',confirmedAt:'2027-01-31T14:09:01Z',
    },
  })
}
