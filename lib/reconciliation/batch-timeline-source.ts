import { z } from 'zod'
import { batchTimelineResponse, type BatchEvent, type BatchTimeline } from './batch-timeline'

const time=z.string().datetime()
const followUp={checkedAt:time}
const second={...followUp,reviewer:z.literal('SIM-BATCH-SECOND-REVIEWER'),spentAt:time}
const rehearsal=z.object({
  quantities:z.tuple([z.literal(80),z.literal(140),z.literal(1200)]),
  reservations:z.literal(1),heldAt:time,checkedAt:time,
  reviewer:z.literal('SIM-BATCH-REVIEWER'),spentAt:time,stoppedAt:time,
  recovery:z.discriminatedUnion('stage',[
    z.object({stage:z.literal('interrupted')}).strict(),
    z.object({stage:z.literal('rechecked'),...followUp}).strict(),
    z.object({stage:z.literal('pending'),...second}).strict(),
    z.object({stage:z.literal('stopped'),...second,stoppedAt:time}).strict(),
    z.object({stage:z.literal('confirmed'),...second,confirmedAt:time}).strict(),
  ]),
}).strict()

export function projectBatchTimeline(raw:unknown):BatchTimeline {
  const data=rehearsal.parse(raw)
  const {recovery}=data
  const events:BatchEvent[]=[
    {kind:'hold',at:data.heldAt},
    {kind:'evidence',at:data.checkedAt,reference:'SIM-CHECK-01'},
    {kind:'first-approval',at:data.spentAt,reviewer:1},
    {kind:'interruption',at:data.stoppedAt},
  ]
  if('checkedAt' in recovery) events.push({kind:'fresh-evidence',at:recovery.checkedAt,reference:'SIM-CHECK-02'})
  if('spentAt' in recovery) events.push({kind:'second-approval',at:recovery.spentAt,reviewer:2})
  if(recovery.stage==='confirmed') events.push({kind:'confirmation',at:recovery.confirmedAt})
  if(recovery.stage==='stopped') events.push({kind:'second-interruption',at:recovery.stoppedAt})
  return batchTimelineResponse().shape.timeline.unwrap().parse({
    batch:'SIM-BATCH-01',orders:data.quantities.length,pieces:data.quantities.reduce<number>((a,b)=>a+b,0),
    reservations:data.reservations,events,
  })
}

// Local replay with illustrative UTC times. A read never opens the private staff
// files, executes the rehearsal, creates a reservation or consumes an approval.
export function readBatchTimeline():BatchTimeline|null {
  if(process.env.NODE_ENV!=='development' && process.env.NODE_ENV!=='test') throw Error('Local history only.')
  return projectBatchTimeline({
    quantities:[80,140,1200],reservations:1,heldAt:'2027-01-22T15:00:00Z',
    checkedAt:'2027-01-22T15:03:00Z',reviewer:'SIM-BATCH-REVIEWER',
    spentAt:'2027-01-22T15:04:00Z',stoppedAt:'2027-01-22T15:04:02Z',
    recovery:{stage:'confirmed',checkedAt:'2027-01-22T15:07:00Z',reviewer:'SIM-BATCH-SECOND-REVIEWER',
      spentAt:'2027-01-22T15:08:00Z',confirmedAt:'2027-01-22T15:08:01Z'},
  })
}
