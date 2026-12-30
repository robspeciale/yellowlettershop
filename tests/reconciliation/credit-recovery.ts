// Offline test supervisor. Only an observed stop at the spend boundary can start a second review.
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { basename, join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { fingerprint, ReviewConflict } from '@/lib/reconciliation/journal'
import { active, dossier, read, requireReview, seal, spentApproval, staffFiles } from './credit-resolution'
import type { CreditRecord } from './supplier-credit-review'

export const secondReviewer = Symbol('second fictional credit reviewer')
export const stopAfterSpend = 86
const pending = 'issued|key|route|spent'
const consumed = 'issued|key|recovery-spent|route|spent'
const digest = z.string().regex(/^[a-f0-9]{64}$/)
const time = z.number().int().safe().positive()
const hash = (value:unknown)=>fingerprint(JSON.stringify(value))
const interruption = z.object({
  id:z.string().uuid(),first:digest,stoppedAt:time,seal:digest,
}).strict()
const response = z.object({
  id:z.string().uuid(),interruption:digest,statement:digest,checkedAt:time,seal:digest,
}).strict()
const decision = z.object({
  id:z.string().uuid(),reviewer:z.literal('SIM-REVIEWER-03'),action:z.literal('confirm-interrupted'),
  interruption:digest,evidence:digest,issuedAt:time,seal:digest,
}).strict()
const proof = z.object({evidence:response,approval:decision}).strict()
const receipt = z.object({approval:digest,at:time,seal:digest}).strict()

function authenticate(dir:string,value:{seal:string}) {
  const {seal:tag,...body} = value
  requireReview(tag===seal(dir,body))
}

function stopRecord(dir:string,identity:string,intent:string) {
  const first = spentApproval(dir,identity,intent)
  const stop = interruption.parse(read(dir,'route'))
  authenticate(dir,stop)
  requireReview(stop.first===hash(first) && stop.stoppedAt>=first.at)
  return {first,stop}
}

function verifyChain(dir:string,identity:string,intent:string) {
  const {first,stop} = stopRecord(dir,identity,intent)
  const second = dir+'.second'
  const {evidence,approval} = proof.parse(read(second,'issued'))
  authenticate(dir,evidence)
  authenticate(second,approval)
  requireReview(evidence.interruption===hash(stop) && evidence.checkedAt>=stop.stoppedAt &&
    evidence.statement!==first.evidence && approval.interruption===hash(stop) &&
    approval.evidence===hash(evidence) && approval.id!==first.request && active(evidence.checkedAt,approval.issuedAt))
  return {evidence,approval}
}

export function recoveredReview(dir:string,identity:string,intent:string) {
  const second = dir+'.second'
  if (staffFiles(dir)!==consumed || staffFiles(second)!=='confirmed|issued|key') return false
  try {
    const {approval,evidence} = verifyChain(dir,identity,intent)
    const spent = receipt.parse(read(dir,'recovery-spent'))
    authenticate(dir,spent)
    return spent.approval===hash(approval) && active(approval.issuedAt,spent.at) &&
      active(evidence.checkedAt,spent.at) && read(second,'confirmed')===seal(second,{spent,approval})
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof z.ZodError || error instanceof ReviewConflict) return false
    throw error
  }
}

export function recoveryReview(root:string,dir:string,identity:string,intent:string,record:CreditRecord,
  verifyHold:(stopped?:boolean)=>void,writeOnce:(path:string,body:string)=>void,
  guard:{stop:()=>void;finish:()=>void}) {
  const second = dir+'.second'
  const original = dossier(record)
  const expected = {...original,evidence:'SIM-EVIDENCE-002',supersedes:original.evidence,
    revision:2,verification:'reconfirmed-after-interruption'}

  function reserve(path:string,value:unknown) {
    try { writeOnce(path,JSON.stringify(value)) }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code!=='EEXIST') throw error
      throw new ReviewConflict('Review already claimed.')
    }
  }

  function interrupt() {
    verifyHold()
    requireReview(staffFiles(dir)==='key' && staffFiles(second)==='key')
    const env:NodeJS.ProcessEnv = {NODE_ENV:'test',ROLLOVER_FIXTURE:'synthetic-only',ROLLOVER_CASE:basename(root)}
    for (const name of ['PATH','SystemRoot','TEMP','TMP','TMPDIR','WINDIR','SYSTEMDRIVE']) {
      if (process.env[name]) env[name]=process.env[name]
    }
    const child = spawnSync(process.execPath,['--require','./tests/setup/register.js',
      'tests/reconciliation/credit-interruption-driver.ts','--worker'],{
      cwd:join(__dirname,'../..'),env,timeout:60000,windowsHide:true,stdio:'ignore',
    })
    if (child.error) throw child.error
    requireReview(child.status===stopAfterSpend && child.signal===null && staffFiles(dir)==='issued|key|spent')
    verifyHold()
    const first = spentApproval(dir,identity,intent)
    requireReview(first.pid===child.pid && first.evidence===hash(original) && first.at<=Date.now())
    const body = {id:randomUUID(),first:hash(first),stoppedAt:Date.now()}
    reserve(join(dir,'route'),{...body,seal:seal(dir,body)})
    stopRecord(dir,identity,intent)
    guard.stop()
    verifyHold(true)
    return 'interrupted' as const
  }

  function open() {
    verifyHold(true)
    requireReview(staffFiles(dir)===pending)
    const {first,stop} = stopRecord(dir,identity,intent)
    const age = Date.now()-stop.stoppedAt
    requireReview(first.evidence===hash(original) && age>=0 && age<15*60_000)
    return stop
  }

  // A new mock supplier response is tied to this exact observed stop.
  function recheck(statement:unknown) {
    const stop = open()
    requireReview(staffFiles(second)==='key' && isDeepStrictEqual(statement,expected))
    const body = {id:randomUUID(),interruption:hash(stop),statement:hash(expected),checkedAt:Date.now()}
    return {...body,seal:seal(dir,body)}
  }

  function authorize(session:unknown,value:unknown) {
    requireReview(session===secondReviewer)
    const stop = open()
    const evidence = response.parse(value)
    authenticate(dir,evidence)
    requireReview(evidence.statement===hash(expected) && evidence.interruption===hash(stop) &&
      evidence.checkedAt>=stop.stoppedAt && active(evidence.checkedAt,Date.now()))
    return {stop,evidence}
  }

  function issue(session:unknown,value:unknown) {
    const {stop,evidence} = authorize(session,value)
    requireReview(staffFiles(second)==='key')
    const body = {id:randomUUID(),reviewer:'SIM-REVIEWER-03',action:'confirm-interrupted',
      interruption:hash(stop),evidence:hash(evidence),issuedAt:Date.now()}
    const approval = decision.parse({...body,seal:seal(second,body)})
    reserve(join(second,'issued'),{evidence,approval})
    return approval
  }

  function confirm(session:unknown,value:unknown,approval:unknown) {
    const {evidence} = authorize(session,value)
    requireReview(staffFiles(second)==='issued|key')
    const issued = verifyChain(dir,identity,intent)
    const at = Date.now()
    requireReview(isDeepStrictEqual({evidence,approval},issued) && active(issued.approval.issuedAt,at) &&
      active(issued.evidence.checkedAt,at))
    const body = {approval:hash(approval),at}
    const spent = {...body,seal:seal(dir,body)}
    reserve(join(dir,'recovery-spent'),spent)
    reserve(join(second,'confirmed'),seal(second,{spent,approval:issued.approval}))
    verifyHold(true)
    requireReview(recoveredReview(dir,identity,intent))
    guard.finish()
    return 'confirmed-existing' as const
  }
  return {interrupt,recheck,issue,confirm}
}
