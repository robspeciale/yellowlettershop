import { z } from 'zod'

// Build the display schema only for a local read. Module-level validation
// otherwise leaves simulation labels in the production dashboard bundle.
export function batchTimelineResponse() {
  if(process.env.NODE_ENV!=='development' && process.env.NODE_ENV!=='test') throw Error('Local history only.')
  // An ordered prefix is still on hold. A second interruption has no automatic recovery.
  const sequence=['hold','evidence','first-approval','interruption','fresh-evidence','second-approval','confirmation'] as const
  const at=z.string().datetime()
  const event=z.discriminatedUnion('kind',[
    z.object({kind:z.literal('hold'),at}).strict(),
    z.object({kind:z.literal('evidence'),at,reference:z.literal('SIM-CHECK-01')}).strict(),
    z.object({kind:z.literal('first-approval'),at,reviewer:z.literal(1)}).strict(),
    z.object({kind:z.literal('interruption'),at}).strict(),
    z.object({kind:z.literal('fresh-evidence'),at,reference:z.literal('SIM-CHECK-02')}).strict(),
    z.object({kind:z.literal('second-approval'),at,reviewer:z.literal(2)}).strict(),
    z.object({kind:z.literal('confirmation'),at}).strict(),
    z.object({kind:z.literal('second-interruption'),at}).strict(),
  ])

  const events=z.array(event).min(1).max(sequence.length).refine(items=>items.every(({at,kind},i)=>{
    if(kind!==sequence[i] && !(i===6 && kind==='second-interruption')) return false
    const time=Date.parse(at)
    if(!Number.isFinite(time) || (i>0 && time<Date.parse(items[i-1].at))) return false
    if(kind==='first-approval' || kind==='second-approval') return time-Date.parse(items[i-1].at)<300_000
    return true
  }),'Inconsistent batch recovery history.')

  const timeline=z.object({
    batch:z.literal('SIM-BATCH-01'),orders:z.literal(3),pieces:z.literal(1420),reservations:z.literal(1),events,
  }).strict()
  return z.object({timeline:timeline.nullable()}).strict()
}

export type BatchTimeline=NonNullable<z.infer<ReturnType<typeof batchTimelineResponse>>['timeline']>
export type BatchEvent=BatchTimeline['events'][number]
