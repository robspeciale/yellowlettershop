// Local test supervisor. An absent confirmation alone does not prove a worker stopped.
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { basename, join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { fingerprint } from '@/lib/reconciliation/journal'
import { active, requireReview, staffFiles } from './credit-resolution'
import { type Context, type ReviewStage, type VerifyHold, type Writer, redstoneStatement, reserve, signed, stored, verifyRedstoneSpend } from './redstone-credit-resolution'

export const secondRedstoneReviewer=Symbol('second independent fictional Redstone reviewer')
export const stoppedAfterApproval=86
const pending='hold|issued|key|spent'
const consumed='hold|issued|key|recovery-spent|spent'
const digest=z.string().regex(/^[0-9a-f]{64}$/)
const time=z.number().int().safe().positive()
const id=z.string().uuid()
const hash=(value:unknown)=>fingerprint(JSON.stringify(value))
const windowOpen=(stop:number,now:number)=>Number.isSafeInteger(now) && now>=stop && now-stop<15*60_000
const stopBody=z.object({id,first:digest,stoppedAt:time}).strict()
const ticketBody=z.object({
  request:id,reviewer:z.literal('SIM-REDSTONE-REVIEWER-03'),action:z.literal('confirm-interrupted'),
  stop:digest,evidence:digest,issuedAt:time,
}).strict()
const spendBody=z.object({approval:digest,at:time}).strict()
const fresh=z.object({id,observedAt:time})

function verified<T extends object>(dir:string,shape:z.ZodType<T>,value:unknown) {
  const record=z.object({body:z.unknown(),seal:digest}).strict().safeParse(value)
  requireReview(record.success)
  const body=shape.safeParse(record.data.body)
  requireReview(body.success && isDeepStrictEqual(record.data,signed(dir,body.data)))
  return body.data
}

function stopped(context:Context) {
  const {dir}=context
  const second=dir+'.second'
  const first=verifyRedstoneSpend(context)
  const stop=verified(second,stopBody,stored(second,'stop'))
  requireReview(stop.first===hash(first) && stop.stoppedAt>=first.at)
  return {dir,second,first,stop}
}
type Stop=ReturnType<typeof stopped>

function response({dir,stop,first}:Stop,reference:string,observedAt:number) {
  const body={...redstoneStatement,id:reference,supersedes:first.evidence,stop:hash(stop),observedAt}
  return {...body,seal:signed(dir,body).seal}
}

function verifyEvidence(state:Stop,value:unknown,when:number) {
  const ref=fresh.safeParse(value)
  requireReview(ref.success)
  const {id:reference,observedAt}=ref.data
  const expected=response(state,reference,observedAt)
  requireReview(reference!==state.first.evidence && observedAt>=state.stop.stoppedAt &&
    active(observedAt,when) && windowOpen(state.stop.stoppedAt,when) && isDeepStrictEqual(value,expected))
  return expected
}

function verifyIssued(state:Stop,when:number) {
  const saved=z.object({approval:z.unknown(),evidence:z.unknown()}).strict()
    .safeParse(stored(state.second,'issued'))
  requireReview(saved.success)
  const {approval,evidence}=saved.data
  const body=verified(state.second,ticketBody,approval)
  const expected=verifyEvidence(state,evidence,body.issuedAt)
  requireReview(body.request!==state.first.request && body.stop===hash(state.stop) &&
    body.evidence===hash(expected) && active(body.issuedAt,when))
  verifyEvidence(state,evidence,when)
  return {approval,evidence}
}

export function verifyRedstoneRecovery(context:Context) {
  const {dir}=context
  requireReview(staffFiles(dir)===consumed && staffFiles(dir+'.second')==='confirmed|issued|key|stop')
  const state=stopped(context)
  const spent=verified(dir,spendBody,stored(dir,'recovery-spent'))
  const {approval}=verifyIssued(state,spent.at)
  requireReview(spent.approval===hash(approval) && isDeepStrictEqual(stored(state.second,'confirmed'),
    signed(state.second,{spent:hash(spent),action:'confirmed-existing'})))
}

export function redstoneRecovery(root:string,verify:VerifyHold,
  write:Writer,move:{stop:()=>void;begin:()=>void;finish:()=>void}) {
  function checked(stage:ReviewStage) {
    requireReview(process.env.NODE_ENV==='test')
    const context=verify(stage)
    requireReview(isDeepStrictEqual(context.facts,redstoneStatement))
    return context
  }

  function interrupt() {
    const context=checked('review-required')
    const {dir}=context
    const second=dir+'.second'
    requireReview(staffFiles(dir)==='hold|key' && staffFiles(second)==='key')
    const env:NodeJS.ProcessEnv={NODE_ENV:'test',REDSTONE_FIXTURE:'synthetic-only',REDSTONE_CASE:basename(root)}
    for (const name of ['PATH','SystemRoot','TEMP','TMP','TMPDIR','WINDIR','SYSTEMDRIVE']) {
      if (process.env[name]) env[name]=process.env[name]
    }
    const worker=spawnSync(process.execPath,['--require','./tests/setup/register.js',
      'tests/reconciliation/redstone-credit-worker.ts'],{
      cwd:join(__dirname,'../..'),env,timeout:60000,stdio:'ignore',windowsHide:true,
    })
    if (worker.error) throw worker.error
    requireReview(worker.status===stoppedAfterApproval && worker.signal===null &&
      staffFiles(dir)===pending && staffFiles(second)==='key')
    const first=verifyRedstoneSpend(checked('review-pending'))
    const stoppedAt=Date.now()
    requireReview(first.pid===worker.pid && first.at<=stoppedAt)
    reserve(second,write,'stop',signed(second,{id:randomUUID(),first:hash(first),stoppedAt}))
    stopped(context)
    move.stop()
    checked('interrupted')
    return 'interrupted' as const
  }

  function open(session:unknown,files:string) {
    requireReview(session===secondRedstoneReviewer)
    const context=checked('interrupted')
    requireReview(staffFiles(context.dir)===pending && staffFiles(context.dir+'.second')===files)
    const state=stopped(context)
    requireReview(windowOpen(state.stop.stoppedAt,Date.now()))
    return state
  }

  function evidence(session:unknown) {
    return response(open(session,'key|stop'),randomUUID(),Date.now())
  }

  function issue(session:unknown,value:unknown) {
    const state=open(session,'key|stop')
    const issuedAt=Date.now()
    const evidence=verifyEvidence(state,value,issuedAt)
    const approval=signed(state.second,ticketBody.parse({
      request:randomUUID(),reviewer:'SIM-REDSTONE-REVIEWER-03',action:'confirm-interrupted',
      stop:hash(state.stop),evidence:hash(evidence),issuedAt,
    }))
    reserve(state.second,write,'issued',{evidence,approval})
    return approval
  }

  function confirm(session:unknown,evidence:unknown,approval:unknown,afterSpend?:()=>never) {
    const state=open(session,'issued|key|stop')
    const at=Date.now()
    const issued=verifyIssued(state,at)
    requireReview(isDeepStrictEqual({approval,evidence},issued))
    // The second reviewer's folder alone cannot roll back this consumption.
    move.begin()
    const spent={approval:hash(issued.approval),at}
    reserve(state.dir,write,'recovery-spent',signed(state.dir,spent))
    if (afterSpend) return afterSpend()
    reserve(state.second,write,'confirmed',signed(state.second,{spent:hash(spent),action:'confirmed-existing'}))
    verifyRedstoneRecovery(checked('recovery-pending'))
    move.finish()
    return 'confirmed-existing' as const
  }
  return {interrupt,evidence,issue,confirm}
}
