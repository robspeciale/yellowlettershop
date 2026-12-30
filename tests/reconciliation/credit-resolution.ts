// Local stand-in for a trusted staff service. Never accept a client role or approval flag.
import { createHmac, randomUUID } from 'node:crypto'
import { lstatSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { fingerprint, ReviewConflict } from '@/lib/reconciliation/journal'
import type { CreditRecord } from './supplier-credit-review'
import december from './month-end.json'

export const reviewer = Symbol('independent fictional credit reviewer')
const lifetime = 5 * 60_000
const digest = z.string().regex(/^[0-9a-f]{64}$/)
const ticket = z.object({
  request:z.string().uuid(), reviewer:z.literal('SIM-REVIEWER-02'),
  action:z.literal('confirm-existing'), identity:digest, intent:digest, evidence:digest,
  issuedAt:z.number().int().safe().positive(),
}).strict()
const signed = z.object({body:ticket,seal:digest}).strict()

export function requireReview(ok:unknown):asserts ok {
  if (!ok) throw new ReviewConflict('Staff confirmation refused.')
}

export function dossier(record:CreditRecord) {
  return {
    ...record.note, evidence:'SIM-EVIDENCE-001', status:'applied',
    originalStatement:december.statement, originalClaim:december.correction.confirm,
    netStatementCents:record.summary.netStatementCents, postingCount:1,
  }
}

export function staffFiles(dir:string) {
  const stat = lstatSync(dir,{throwIfNoEntry:false})
  return stat?.isDirectory() ? readdirSync(dir).sort().join('|') : null
}

export function read(dir:string,name:string) {
  const path = join(dir,name)
  try {
    const stat = lstatSync(path)
    requireReview(stat.isFile() && stat.nlink===1 && stat.size<=2048)
    return JSON.parse(readFileSync(path,'utf8')) as unknown
  } catch (error) {
    // A competing review can consume the file between listing and opening it.
    if ((error as NodeJS.ErrnoException).code==='ENOENT') throw new ReviewConflict('Approval unavailable.')
    throw error
  }
}

export function active(issued:number,when:number) {
  return Number.isSafeInteger(when) && issued<=when && when-issued<lifetime
}

// The fixture key belongs to the simulated authority. Never accept it from the caller.
export function seal(dir:string,value:object) {
  const path = join(dir,'key')
  const file = lstatSync(path)
  requireReview(file.isFile() && file.size===64 && file.nlink===1)
  return createHmac('sha256',readFileSync(path)).update(JSON.stringify(value)).digest('hex')
}

export function spentApproval(dir:string,identity:string,intent:string) {
  const approval = signed.parse(read(dir,'issued'))
  const spent = z.object({
    approval:digest,pid:z.number().int().positive(),at:z.number().int().safe(),seal:digest,
  }).strict().parse(read(dir,'spent'))
  const {body} = approval
  const {seal:tag,...receipt} = spent
  requireReview(body.identity===identity && body.intent===intent &&
    approval.seal===seal(dir,body) && spent.approval===fingerprint(JSON.stringify(approval)) &&
    active(body.issuedAt,spent.at) && tag===seal(dir,receipt))
  return {request:body.request,evidence:body.evidence,...receipt}
}

// A historical confirmation remains valid after the short approval window closes.
export function confirmedReview(dir:string,identity:string,intent:string) {
  if (staffFiles(dir)!=='confirmed|issued|key|route|spent') return false
  try {
    const spent = spentApproval(dir,identity,intent)
    const result = z.object({approval:digest,confirmedAt:z.number().int().safe()}).strict().parse(read(dir,'confirmed'))
    return read(dir,'route')==='ordinary' && result.confirmedAt===spent.at &&
      result.approval===seal(dir,{spent,confirmedAt:result.confirmedAt})
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof z.ZodError || error instanceof ReviewConflict) return false
    throw error
  }
}

export function staffDecision(dir:string,identity:string,intent:string,record:CreditRecord,
  verifyHold:()=>void,writeOnce:(path:string,body:string)=>void,finish:()=>void) {
  const expected = dossier(record)
  const evidence = fingerprint(JSON.stringify(expected))

  function reserve(name:'issued'|'spent'|'route'|'confirmed',value:unknown) {
    try { writeOnce(join(dir,name),JSON.stringify(value)) }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code!=='EEXIST') throw error
      throw new ReviewConflict('Approval unavailable.')
    }
  }

  function authorize(session:unknown,supplied:unknown) {
    requireReview(process.env.NODE_ENV==='test' && session===reviewer && isDeepStrictEqual(supplied,expected))
    verifyHold()
  }

  // Issuance and consumption are separate operations in the simulated authority.
  // Neither is included in the app, acceptance or rollback-guard backups.
  function issue(session:unknown,supplied:unknown) {
    authorize(session,supplied)
    requireReview(staffFiles(dir)==='key')
    const body = ticket.parse({
      request:randomUUID(),reviewer:'SIM-REVIEWER-02',action:'confirm-existing',
      identity,intent,evidence,issuedAt:Date.now(),
    })
    const approval = {body,seal:seal(dir,body)}
    reserve('issued',approval)
    return approval
  }

  function confirm(session:unknown,supplied:unknown,value:unknown,afterSpend?:()=>never) {
    authorize(session,supplied)
    const approval = signed.parse(value)
    const {body} = approval
    requireReview(staffFiles(dir)==='issued|key' && isDeepStrictEqual(read(dir,'issued'),approval) &&
      approval.seal===seal(dir,body) && body.identity===identity && body.intent===intent && body.evidence===evidence)
    const confirmedAt = Date.now()
    requireReview(active(body.issuedAt,confirmedAt))
    // Exclusive creation chooses one winner even if competing processes both
    // read the pending approval. Losing the confirmation cannot undo this claim.
    const receipt = {approval:fingerprint(JSON.stringify(approval)),pid:process.pid,at:confirmedAt}
    reserve('spent',{...receipt,seal:seal(dir,receipt)})
    if (afterSpend) return afterSpend()
    // The supervisor and normal completion compete for the same exclusive path.
    reserve('route','ordinary')
    const spent = spentApproval(dir,identity,intent)
    reserve('confirmed',{approval:seal(dir,{spent,confirmedAt}),confirmedAt})
    // An interruption after consumption keeps the hold. Never replace the original credit.
    verifyHold()
    requireReview(confirmedReview(dir,identity,intent))
    finish()
    return 'confirmed-existing' as const
  }
  return {issue,confirm}
}
