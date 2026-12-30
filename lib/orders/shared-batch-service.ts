import {z} from 'zod'
import {sharedAction,sharedState,type SharedState} from './shared-batch-contract'
import {BatchWitness,WitnessConflict,WitnessHold} from './shared-batch-witness'

export type ReservationWitness=Pick<BatchWitness,'position'|'verify'|'begin'|'cancel'|'commit'|'reviewHistory'>
type Database={query:(sql:string)=>Promise<string>}

export function sqlJson(value:unknown) {
  return "convert_from(decode('"+Buffer.from(JSON.stringify(value)).toString('base64')+"','base64'),'UTF8')::jsonb"
}

// A restore can lose just the current assignment rows while retaining all events.
// Reconstruct their expected state from immutable receipts in the same snapshot.
const audit=`with latest as (
    select distinct on (reservation_id) reservation_id,receipt from yls_batch.batch_events
    order by reservation_id,seq desc
  ), expected as (
    select reservation_id,m.* from latest cross join lateral yls_batch.members(receipt->'runs') m
    where receipt->>'state'<>'dissolved'
  ), discrepancies as (
    select 1 from latest l full join yls_batch.batch_reservations r on r.id=l.reservation_id
      left join yls_batch.batch_plans p on p.id=r.plan_id
      where r.id is null or l.reservation_id is null or l.receipt is distinct from
        jsonb_build_object('reservationId',r.id,'state',r.state,'owner',r.owner_id,'version',r.version,
          'planId',r.plan_id,'snapshot',p.snapshot,'orders',(select array_agg(item order by item)
            from yls_batch.members(p.runs)),'runs',(select jsonb_agg(jsonb_build_object(
              'pieces',pieces,'orders',members) order by run_no) from yls_batch.batch_runs where reservation_id=r.id))
    union all
    select 1 from expected e full join yls_batch.order_assignments a on a.order_id=e.item
      where (a.reservation_id,a.run_no) is distinct from (e.reservation_id,e.run)
    union all
    select 1 from (select m.item,count(*) n from latest cross join lateral yls_batch.members(receipt->'runs') m
      where receipt->>'state'='dissolved' group by m.item) d
      full join yls_batch.order_assignments a on a.order_id=d.item
      where a.version is distinct from coalesce(d.n,0)+1
  )
  select jsonb_build_object('consistent',not exists(select from discrepancies),'records',
    coalesce((select jsonb_agg(jsonb_build_object('operationId',operation_id,'actor',actor,
      'request',request,'seq',seq,'at',occurred_at at time zone 'UTC','receipt',receipt)::text order by seq)
      from yls_batch.batch_events),'[]'::jsonb))`

const receipt=z.object({
  reservationId:z.string().uuid(),owner:z.string().uuid(),version:z.number().int(),state:z.string(),
  planId:z.string().uuid(),snapshot:z.string(),orders:z.array(z.string().uuid()),
  runs:z.array(z.object({orders:z.array(z.string().uuid()),pieces:z.number()})),
}).strict()

export class SharedBatchService {
  private actor:string
  constructor(private db:Database,private witness:ReservationWitness,staffId:string) {
    if(process.env.NODE_ENV!=='test') throw Error('Disposable exercise only')
    this.actor="'"+z.string().uuid().parse(staffId)+"'::uuid"
  }

  private authorize() {
    return this.db.query('select yls_batch.authorize('+this.actor+')')
  }

  async history() {
    await this.authorize()
    const {consistent,records}=z.object({consistent:z.boolean(),records:z.array(z.string())})
      .parse(JSON.parse(await this.db.query(audit)))
    // This sentinel cannot be accepted as an operation. It forces a durable
    // review even if the event count alone still matches the checkpoint.
    return consistent?records:[...records,'inconsistent assignments']
  }

  async act(raw:unknown,lookupOnly=false) {
    const cmd=sharedAction.parse(raw)
    await this.authorize()
    const position=this.witness.position()
    const before=await this.history()
    this.witness.verify(before,position)
    const lookup=lookupOnly || before.some(row=>JSON.parse(row).operationId===cmd.operationId)
    const token=lookup?null:this.witness.begin(before,cmd.operationId,position)
    let result:string
    try {
      result=await this.db.query(`select yls_batch.apply(${this.actor},${sqlJson(cmd)},${lookup})`)
    } catch(error) {
      // Only a definitive refusal of this one atomic statement can clear
      // the pending marker. Losing the connection is not a refusal.
      if(token && error instanceof Error && 'sqlState' in error && ['YB409','42501','23505'].includes(String(error.sqlState))) {
        this.witness.cancel(token,await this.history())
      }
      throw error
    }
    const accepted=receipt.parse(JSON.parse(result))
    const after=await this.history()
    if(token) this.witness.commit(token,after)
    else this.witness.verify(after,position)
    return accepted
  }

  // Store a non-authoritative redacted projection for staff reporting.
  async recordReviews() {
    await this.authorize()
    const events=this.witness.reviewHistory()
    await this.db.query(`insert into yls_batch.batch_recovery_reviews
      select (e->>'reference')::uuid,n::int,e->>'action',e->>'staff',(e->>'at')::timestamptz
      from jsonb_array_elements(${sqlJson(events)}) with ordinality as logs(e,n)
      on conflict do nothing`)
  }

  async read():Promise<SharedState> {
    await this.authorize()
    let held=false
    let position:string|undefined
    try {
      position=this.witness.position()
      this.witness.verify(await this.history(),position)
    } catch(error) {
      if(!(error instanceof WitnessHold)) throw error
      held=true
    }
    const raw=await this.db.query(`select jsonb_build_object('staff',yls_batch.authorize(${this.actor}),
      'held',${held},'plans',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'label',p.label,
        'contributionCents',p.contribution_cents,'runs',(
          select jsonb_agg(jsonb_build_object('orders',(
            select array_agg(a.label order by a.label) from yls_batch.order_assignments a
            where a.order_id in (select value::uuid from jsonb_array_elements_text(g->'orders'))),
            'pieces',(g->>'pieces')::int) order by n)
          from jsonb_array_elements(p.runs) with ordinality groups(g,n))) order by p.label)
        from yls_batch.batch_plans p where not ${held} and yls_batch.current_plan(p,null)),'[]'),
      'reservations',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'version',r.version,
        'owner',s.label,'mine',r.owner_id=${this.actor},'pieces',(select sum(pieces)
          from yls_batch.batch_runs where reservation_id=r.id),
        'state',case when r.state='dissolved' then r.state
          when ${held} or not yls_batch.current_plan(p,r.id) then 'held' else r.state end,
        'overdue',r.state<>'dissolved' and exists(select from yls_batch.order_assignments a
          where a.reservation_id=r.id and a.release_by<=clock_timestamp()),
        'orders',(select array_agg(a.label order by a.label) from yls_batch.members(p.runs) m
          join yls_batch.order_assignments a on m.item=a.order_id)) order by r.created_at desc)
        from yls_batch.batch_reservations r join yls_batch.batch_plans p on r.plan_id=p.id
          join yls_batch.staff s on s.actor=r.owner_id),'[]'),
      'events',coalesce((select jsonb_agg(jsonb_build_object('action',e.request->>'action',
        'reference',e.reservation_id,'at',e.occurred_at,'staff',s.label) order by e.seq desc)
        from yls_batch.batch_events e join yls_batch.staff s on s.actor=e.actor),'[]'))`)
    const state=sharedState.parse(JSON.parse(raw))
    state.events.push(...this.witness.reviewHistory())
    state.events.sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))
    if(!held && this.witness.position()!==position) throw new WitnessConflict()
    await this.authorize()
    return state
  }
}
