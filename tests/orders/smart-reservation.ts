// Test-only shared reservations for the fixed Smart Batch Planner examples.
import { randomBytes, randomUUID } from 'node:crypto'
import { closeSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { z } from 'zod'
import { planQueue, reviewQueue, type Decision } from '@/lib/orders/smart-batch'
import { demoQueue } from '@/lib/orders/smart-batch-demo'
import { fingerprint, ReviewConflict } from '@/lib/reconciliation/journal'
import { requireReview } from '../reconciliation/credit-resolution'
import { openIncident, reviewMarker, reviewStages, staffResolution, verifyResolution, type ReviewStage } from './smart-reservation-resolution'

export const staffA = {verified:true,workspace:'SIM-YLS',id:'SIM-A',role:'admin'} as const
export const staffB = {verified:true,workspace:'SIM-YLS',id:'SIM-B',role:'super_admin'} as const
const staff = z.union([
  z.object({verified:z.literal(true),workspace:z.literal('SIM-YLS'),id:z.literal('SIM-A'),role:z.literal('admin')}).strict(),
  z.object({verified:z.literal(true),workspace:z.literal('SIM-YLS'),id:z.literal('SIM-B'),role:z.literal('super_admin')}).strict(),
])
const scenario = z.enum(['standard','first','pending','validated'])
const request = z.object({
  queue:scenario, snapshot:z.string().regex(/^[a-f0-9]{64}$/), key:z.string().min(1).max(256),
}).strict()
const identifier=z.string().uuid()
export const reservationIntent=request.extend({operationId:identifier})
const receipt = reservationIntent.extend({owner:z.enum(['SIM-A','SIM-B']),reservationId:identifier})
type Receipt = z.infer<typeof receipt>
type Queue = Parameters<typeof demoQueue>[0]
export type Selection = z.infer<typeof request>
export type BatchStage = 'batch-a'|'batch-b'|'batch-replay'
export type ConfirmationStage = 'batch-interrupt'|'batch-recover'|'batch-save'

export class BatchReviewRequired extends ReviewConflict {
  readonly code='BATCH_RESERVATION_REVIEW_REQUIRED'
  constructor(readonly reason:'rollback'|'held'|'checkpoint'|'incomplete'|'mismatch'|'confirmation') {
    super('Hold the simulated batch for staff review.')
  }
}

function check(ok:unknown):asserts ok {
  if (!ok) throw Error('Hold the simulated batch for staff review.')
}

function exclusive(path:string,content:string) {
  const fd=openSync(path,'wx',0o600)
  try { writeFileSync(fd,content); fsyncSync(fd) } finally { closeSync(fd) }
}

function read(path:string) {
  const stat=lstatSync(path)
  check(stat.isFile() && stat.nlink===1 && stat.size<=1024)
  return readFileSync(path,'utf8')
}

export function acceptancePath(root:string) {
  check(process.env.NODE_ENV==='test' && resolve(root)===root && dirname(root)===resolve(tmpdir()) &&
    /^yls-batch-[a-f0-9]{24}$/.test(basename(root)) && lstatSync(root,{throwIfNoEntry:false})?.isDirectory())
  return join(dirname(root),'yls-batch-acceptance-'+fingerprint(root).slice(0,24))
}

export const checkpointPath=(root:string)=>acceptancePath(root)+'.checkpoint'

export function batchRoot() {
  check(process.env.NODE_ENV==='test')
  const root=join(resolve(tmpdir()),'yls-batch-'+randomBytes(12).toString('hex'))
  mkdirSync(root,{mode:0o700})
  for(const dir of [join(root,'reservations'),acceptancePath(root),checkpointPath(root)]) {
    mkdirSync(dir,{mode:0o700})
    exclusive(join(dir,'0000.start'),fingerprint(dir))
  }
  return root
}

function current(queue:Queue,history:Decision[]) {
  const input=demoQueue(queue)
  const reserved=new Set(history.flatMap(row=>row.ids))
  for(const item of input.orders) if(reserved.has(item.order.id)) item.reserved=true
  return input
}

// Rebuild each choice from the frozen fictional evidence. Neither order IDs nor
// payment/approval flags from a request can authorize a reservation.
function decide(selection:Selection,history:Decision[]) {
  const input=current(selection.queue,history)
  const {snapshot}=planQueue(input)
  if(fingerprint(snapshot)!==selection.snapshot) return null
  const decision=reviewQueue(input,snapshot,selection.key,'select','Simulated staff review',history)
  return decision.ok ? decision.history.at(-1)! : null
}

const slot=(n:number)=>String(n).padStart(4,'0')

function registerFiles(dir:string) {
  check(lstatSync(dir,{throwIfNoEntry:false})?.isDirectory())
  return readdirSync(dir).sort()
}

function readRegister(dir:string,names=registerFiles(dir)) {
  let previous=fingerprint(dir)
  check(names.length%2===1 && names[0]==='0000.start' && read(join(dir,names[0]))===previous)
  const records:string[]=[]
  const heads:string[]=[]
  for(let i=1;i<names.length;i+=2) {
    const next=slot(records.length+1)
    check(names[i]===next+'.record' && names[i+1]===next+'.seal')
    const value=read(join(dir,names[i]))
    previous=fingerprint(previous+value)
    check(read(join(dir,names[i+1]))===previous)
    heads.push(previous)
    records.push(value)
  }
  const next=join(dir,slot(records.length+1))
  // Comparing the original file list first lets the losing writer report a
  // conflict even while the winner is still writing its next pair.
  function unchanged() {
    const now=registerFiles(dir)
    if(now.length!==names.length) return false
    return readRegister(dir,now).previous===previous
  }
  return {records,heads,previous,next,unchanged}
}

// Each checkpoint binds the case and position to the full acceptance history
// through that position. It contains no customer, order or staff identifiers.
const binding=(dir:string,n:number,head:string)=>fingerprint(JSON.stringify([dir,n,head]))

// Another reader can place the hold between our directory listing and
// opening or moving the committed marker.
function markerError(base:string,error:unknown,generation=1):never {
  if((error as NodeJS.ErrnoException).code!=='ENOENT') throw error
  const held=reviewStages.some(stage=>lstatSync(reviewMarker(base,generation,stage),{throwIfNoEntry:false})?.isFile())
  throw new BatchReviewRequired(held?'held':'incomplete')
}

function holdCheckpoint(dir:string,n:number,head:string,completed:number,reason:'rollback'|'mismatch'):never {
  // Consume the committed marker. Returning either backup or losing the hold
  // file cannot silently turn this into a valid committed checkpoint again.
  const base=join(dir,slot(n))
  const generation=completed+1
  const source=base+(completed?'.confirmed-'+completed:'.committed')
  const target=join(dir,reviewMarker(slot(n),generation,'review-required'))
  try { renameSync(source,target) }
  catch(error) { markerError(base,error,generation) }
  openIncident({dir,slot:slot(n),head,generation},exclusive)
  throw new BatchReviewRequired(reason)
}

function verifiedAcceptance(root:string,writerCount?:number,stage?:ReviewStage) {
  const dir=checkpointPath(root)
  const register=acceptancePath(root)
  if(!lstatSync(dir,{throwIfNoEntry:false})?.isDirectory()) throw new BatchReviewRequired('checkpoint')
  const names=registerFiles(dir)
  if(names[0]!=='0000.start' || read(join(dir,names[0]))!==fingerprint(dir)) {
    throw new BatchReviewRequired('checkpoint')
  }
  const holds=names.filter(name=>reviewStages.some(s=>name.endsWith('.'+s)))
  if(!stage && holds.length) throw new BatchReviewRequired('held')
  if(stage) requireReview(holds.length===1 && holds[0].endsWith('.'+stage))
  // A competing session can observe a claim before the winner commits. It
  // must lose its slot, without declaring a completed reservation rolled back.
  if(names.length%2===0 || names.some(name=>name.endsWith('.pending'))) {
    if(writerCount!==undefined && names.includes(slot(writerCount+1)+'.intent')) return null
    throw new BatchReviewRequired('incomplete')
  }
  const count=(names.length-1)/2
  const heads:string[]=[]
  let completed=0
  for(let n=1;n<=count;n++) {
    const base=slot(n)
    const pair=names.slice(2*n-1,2*n+1)
    const markerName=pair.find(name=>name!==base+'.intent')
    if(!markerName || !pair.includes(base+'.intent')) {
      throw new BatchReviewRequired('checkpoint')
    }
    if(stage && n===count) {
      const generation=Number(markerName.split('.')[1]) || 1
      requireReview(Number.isSafeInteger(generation) && generation>=1 && markerName===reviewMarker(base,generation,stage))
      completed=generation-1
    } else {
      completed=Number(markerName.split('.confirmed-')[1] ?? 0)
      if(!Number.isSafeInteger(completed) || completed<0 ||
          markerName!==base+(completed?'.confirmed-'+completed:'.committed')) {
        throw new BatchReviewRequired('checkpoint')
      }
    }
    const path=join(dir,base)
    const head=read(path+'.intent')
    let marker:string
    try { marker=read(join(dir,markerName)) }
    catch(error) {
      if(stage && n===count && (error as NodeJS.ErrnoException).code==='ENOENT' &&
          (reviewStages.some(s=>s!==stage && lstatSync(reviewMarker(path,completed+1,s),{throwIfNoEntry:false})?.isFile()) ||
            lstatSync(path+'.confirmed-'+(completed+1),{throwIfNoEntry:false})?.isFile())) {
        throw new ReviewConflict('Reservation approval already consumed.')
      }
      markerError(path,error,completed+1)
    }
    if(!/^[a-f0-9]{64}$/.test(head) || marker!==binding(dir,n,head)) {
      throw new BatchReviewRequired('checkpoint')
    }
    if(completed) {
      try { verifyResolution({dir,slot:base,head,generation:completed}) }
      catch(error) {
        // Invalid decision records must keep a cold app on a staff hold.
        // Unexpected execution failures still fail the rehearsal.
        if(error instanceof ReviewConflict || error instanceof z.ZodError || error instanceof SyntaxError ||
            (error as NodeJS.ErrnoException).code==='ENOENT') throw new BatchReviewRequired('confirmation')
        throw error
      }
    }
    heads.push(head)
  }
  const files=registerFiles(register)
  if(files.length>2*count+1) {
    if(writerCount!==undefined) return null
    throw new BatchReviewRequired('incomplete')
  }
  const accepted=readRegister(register,files)
  const mismatch=heads.some((head,i)=>head!==accepted.heads[i])
  if(stage) requireReview(count>0 && !mismatch)
  if(mismatch) holdCheckpoint(dir,count,heads[count-1],completed,accepted.records.length<count?'rollback':'mismatch')
  return {...accepted,generation:completed+1}
}

function historyFor(root:string,stage?:ReviewStage) {
  const accepted=verifiedAcceptance(root,undefined,stage)
  check(accepted)
  const local=readRegister(join(root,'reservations'))
  const history:Decision[]=[]
  const saved:Receipt[]=[]
  let matched=0
  for(const value of accepted.records) {
    // A restored app may lack earlier receipts. Every local receipt must
    // still be present in the same order in the independent register.
    if(value===local.records[matched]) matched++
    const record=receipt.parse(JSON.parse(value))
    check(record.operationId!==record.reservationId && !saved.some(row=>
      row.operationId===record.operationId || row.reservationId===record.reservationId))
    const decision=decide(record,history)
    check(decision)
    history.push(decision)
    saved.push(record)
  }
  check(matched===local.records.length)
  return {local,accepted,history,saved}
}

function loadBook(root:string,actor:unknown) {
  const owner=staff.parse(actor).id
  return {owner,...historyFor(root)}
}

export function reviewBatchHold(root:string) {
  return staffResolution(stage=>{
    const {local,accepted,history,saved}=historyFor(root,stage)
    // Resolving the hold needs both complete original histories. The normal
    // app-only recovery path may instead read a verified subset.
    requireReview(local.records.length===accepted.records.length)
    const last=saved.length-1
    return {dir:checkpointPath(root),slot:slot(saved.length),head:accepted.previous,
      generation:accepted.generation,facts:{...saved[last],ids:history[last].ids}}
  },exclusive,root)
}

// A lost confirmation is a read of the original operation. Never fall back
// to reserving again, even if this register has no matching record.
export function retryReservation(root:string,actor:unknown,raw:unknown) {
  const intent=reservationIntent.parse(raw)
  const {owner,saved,history}=loadBook(root,actor)
  const index=saved.findIndex(row=>row.operationId===intent.operationId)
  const row=saved[index]
  if(!row || row.owner!==owner || row.key!==intent.key ||
      row.queue!==intent.queue || row.snapshot!==intent.snapshot) return {status:'review' as const}
  return {status:'recovered' as const,reservationId:row.reservationId,ids:[...history[index].ids]}
}

export function reservationBook(root:string,actor:unknown) {
  const {owner,local,accepted,history,saved}=loadBook(root,actor)

  function refresh() {
    check(staff.parse(actor).id===owner)
    return loadBook(root,actor)
  }

  function view(queue:Queue) {
    const plan=planQueue(current(scenario.parse(queue),refresh().history))
    return {plan,selection:{queue,key:plan.recommended.key,snapshot:fingerprint(plan.snapshot)}}
  }

  // Two sessions can validate the same snapshot. They must contend for exactly
  // the same next slot. Never advance to a later slot on a lost race.
  function reserve(raw:Selection,operationId:string=randomUUID()) {
    check(process.env.NODE_ENV==='test' && staff.parse(actor).id===owner)
    const selection=request.parse(raw)
    identifier.parse(operationId)
    // Check the independent checkpoint even for a cached duplicate or an
    // old session whose two restored folders both appear unchanged.
    const current=verifiedAcceptance(root,saved.length)
    if(!current || current.previous!==accepted.previous) return 'conflict'
    if(saved.some(row=>row.key===selection.key || row.operationId===operationId)) return 'conflict'
    const decision=decide(selection,history)
    if(!decision) {
      const original=decide(selection,[])
      return original && history.some(row=>row.ids.some(id=>original.ids.includes(id))) ? 'conflict' : 'stale'
    }
    if(!accepted.unchanged() || !local.unchanged()) return 'conflict'
    const text=JSON.stringify(receipt.parse({...selection,owner,operationId,reservationId:randomUUID()}))
    const head=fingerprint(accepted.previous+text)
    const dir=checkpointPath(root)
    const position=saved.length+1
    const base=join(dir,slot(position))
    try { exclusive(base+'.intent',head) }
    catch(error) {
      if((error as NodeJS.ErrnoException).code==='EEXIST') return 'conflict'
      throw error
    }
    exclusive(base+'.pending',binding(dir,position,head))
    exclusive(accepted.next+'.seal',head)
    exclusive(local.next+'.seal',fingerprint(local.previous+text))
    exclusive(local.next+'.record',text)
    exclusive(accepted.next+'.record',text)
    renameSync(base+'.pending',base+'.committed')
    return 'reserved'
  }

  return {view,reserve,get entries() {
    const latest=refresh()
    return latest.saved.map(({owner,key},i)=>({owner,key,ids:[...latest.history[i].ids]}))
  }}
}
