import { createHash, sign, verify, type KeyObject } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { BillingHold } from './billing-reservation'
import { pilotValidationPolicy } from './pilot-validation'

const token = z.string().regex(/^[A-Za-z0-9-]{1,80}$/)
const uuid = z.string().uuid().refine(value=>value===value.toLowerCase())
const positive = z.number().int().safe().positive()
const clock = positive.max(8_640_000_000_000_000)
const row = z.object({ref:token,revision:positive}).strict()
const limit = pilotValidationPolicy.maxFresh
const ordered = (refs:string[]) => refs.every((value,i)=>!i || refs[i-1]<value)
const mapping = {
  link:token, team:token, owner:token, draft:token, revision:positive, mailAt:clock,
  selection:z.array(row).min(1).max(limit), fresh:z.array(token).min(1).max(limit),
}
export const expectedTransfer = z.object(mapping).strict().refine(context=>{
  const selected = context.selection.map(r=>r.ref)
  return ordered(selected) && ordered(context.fresh) && context.fresh.every(ref=>selected.includes(ref))
})
export type TransferContext = z.infer<typeof expectedTransfer>

const payload = z.object({
  v:z.literal(1), issuer:z.literal('tessaras-simulation'), audience:z.literal('yls-simulation'),
  transfer:uuid,...mapping, op:z.enum(['offer','status','cancel']), nonce:uuid, issuedAt:clock,
}).strict()
const envelope = z.object({
  payload,signature:z.string().regex(/^[A-Za-z0-9_-]{86}$/),statement:z.unknown(),
}).strict()

export const digestOf = (value:unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')

export function requireTransfer(value:unknown):asserts value {
  if (!value) throw new BillingHold('Hold transfer for review.')
}

export function readRequest(raw:unknown,key:KeyObject,expected:TransferContext,now:number) {
  const {payload:data,signature,statement} = envelope.parse(raw)
  const {v,issuer,audience,transfer,op,nonce,issuedAt,...context} = data
  const bytes = Buffer.from(signature,'base64url')
  requireTransfer(process.env.NODE_ENV==='test' && v===1 && issuer!==undefined && audience!==undefined &&
    key.type==='public' && key.asymmetricKeyType==='ed25519' && bytes.toString('base64url')===signature &&
    verify(null,Buffer.from(JSON.stringify(data)),key,bytes) && isDeepStrictEqual(context,expected) &&
    clock.safeParse(now).success && now>=issuedAt && now-issuedAt<60_000 &&
    (op==='offer' ? !!statement : statement===null))
  return {transfer,context,op,nonce,issuedAt,statement}
}

type Verdict = {
  sequence:number; state:'accepted'|'uncertain'|'cancelled'|'completed'
  receipt:string|null; completedAt:number|null
}

// The only caller derives a verdict from the original journal after commit.
export function responseFor(
  request:ReturnType<typeof readRequest>,verdict:Verdict,key:KeyObject,issuedAt:number,
) {
  requireTransfer(process.env.NODE_ENV==='test' && key.type==='private' && key.asymmetricKeyType==='ed25519' &&
    clock.safeParse(issuedAt).success && issuedAt>=request.issuedAt && issuedAt-request.issuedAt<60_000 &&
    (verdict.completedAt===null || issuedAt>=verdict.completedAt))
  const {transfer,context,nonce} = request
  const {sequence,state,receipt,completedAt} = verdict
  const data = {
    v:1,issuer:'yls-simulation',audience:'tessaras-simulation',transfer,...context,
    nonce,issuedAt,sequence,state,receipt,completedAt,
  }
  return {payload:data,signature:sign(null,Buffer.from(JSON.stringify(data)),key).toString('base64url')}
}
