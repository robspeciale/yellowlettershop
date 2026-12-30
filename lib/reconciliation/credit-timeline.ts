import { z } from 'zod'

// This is a display contract. Never pass through approval bodies, actors or supplier files.
const at = z.string().datetime()
const reference = z.string().regex(/^SIM-EVIDENCE-\d{3}$/)
const event = z.discriminatedUnion('kind',[
  z.object({kind:z.literal('evidence'),at,reference}).strict(),
  z.object({kind:z.literal('first-approval'),at,reviewer:z.literal(1)}).strict(),
  z.object({kind:z.literal('interruption'),at}).strict(),
  z.object({kind:z.literal('fresh-evidence'),at,reference,supersedes:reference}).strict(),
  z.object({kind:z.literal('second-approval'),at,reviewer:z.literal(2)}).strict(),
  z.object({kind:z.literal('confirmation'),at}).strict(),
])
const sequence = ['evidence','first-approval','interruption','fresh-evidence','second-approval','confirmation']
const events = z.array(event).min(1).max(sequence.length).refine(events=>{
  const first = events[0]
  return first?.kind==='evidence' && events.every((entry,index)=>{
    if (entry.kind!==sequence[index] || !Number.isFinite(Date.parse(entry.at)) ||
        (index>0 && Date.parse(entry.at)<Date.parse(events[index-1].at))) return false
    return entry.kind!=='fresh-evidence' ||
      (entry.reference!==first.reference && entry.supersedes===first.reference)
  })
},'Incomplete or inconsistent history.')

const common = {
  creditCents:z.number().int().safe().positive(),
  postings:z.literal(1),customerDeltaCents:z.literal(0),events,
}
const history = z.object({
  ...common,credit:z.string().regex(/^SIM-CN-\d{3}$/),
  receipt:z.string().regex(/^SIM-\d{3}$/),
  heldClaim:z.string().regex(/^T\d{1,4}$/),
}).strict()
const redstone = z.object({
  ...common,credit:z.string().regex(/^SIM-C\d+$/),invoice:z.string().regex(/^SIM-I\d+$/),
  receipt:z.string().regex(/^SIM-R\d+$/),events:events.refine(items=>items.length>=3),
}).strict()

export const timelineResponse = z.object({timeline:history.nullable()}).strict()
export const redstoneTimelineResponse = z.object({timeline:redstone.nullable()}).strict()
export type RedstoneTimeline = z.infer<typeof redstone>
export type CreditTimeline = z.infer<typeof history>
export type CreditEvent = z.infer<typeof event>
