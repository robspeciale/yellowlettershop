import { createPublicKey, verify, type KeyObject } from 'node:crypto'
import { z } from 'zod'
import { digestOf, requireTransfer, type TransferContext } from './transfer-wire'

const digest = z.string().regex(/^[a-f0-9]{64}$/)
const positive = z.number().int().positive().safe()
const id = z.string().uuid().refine(value=>value===value.toLowerCase())
const payload = z.object({
  v:z.literal(1), action:z.literal('confirm-existing'), vault:id, generation:positive, attempt:id,
  assignment:digest, result:digest, head:digest, observed:positive, issued:positive,
}).strict()
const envelope = z.object({
  body:z.string().min(1).max(1024), signature:z.string().regex(/^[A-Za-z0-9_-]{86}$/),
}).strict()
type Release = {
  caseId:string, vault:string, generation:number, issued:number, receipt?:string, interruption?:string
}
export type DelayedReceipt = Readonly<z.infer<typeof payload>>

// Both staff decisions pin the exact external key and message. The test
// supervisor separately checks the original interrupted attempt before
// releasing either worker. No key, path or outcome comes from a client.
export function verifyDelayedReceipt(
  grant:Release, head:string, reviewer:KeyObject, peer:KeyObject, signer:string,
) {
  const {MACHINE_RECEIPT_KEY:pem,MACHINE_RECEIPT_PROOF:raw}=process.env
  if (grant.receipt===undefined && pem===undefined && raw===undefined) return undefined
  requireTransfer(process.env.NODE_ENV==='test' && grant.interruption && grant.generation>1 &&
    pem && pem.length<=256 && raw && raw.length<=2048 && grant.receipt===digestOf([pem,raw]))
  const key=createPublicKey(pem)
  requireTransfer(key.asymmetricKeyType==='ed25519' &&
    key.export({type:'spki',format:'pem'})===pem &&
    !key.equals(reviewer) && !key.equals(peer) && !key.equals(createPublicKey(signer)))
  const signed=envelope.parse(JSON.parse(raw))
  const signature=Buffer.from(signed.signature,'base64url')
  requireTransfer(JSON.stringify(signed)===raw && signature.toString('base64url')===signed.signature &&
    verify(null,Buffer.from(signed.body),key,signature))
  const proof=payload.parse(JSON.parse(signed.body))
  requireTransfer(JSON.stringify(proof)===signed.body && proof.vault===grant.vault &&
    proof.generation===grant.generation && proof.attempt!==grant.caseId && proof.head===head &&
    proof.observed<=proof.issued && proof.issued<=grant.issued)
  return Object.freeze(proof)
}

export function assignmentDigest(id:string, context:TransferContext) {
  const {link,team,owner,draft,revision,mailAt,selection,fresh}=context
  return digestOf([id,link,team,owner,draft,revision,mailAt,selection.map(row=>[row.ref,row.revision]),fresh])
}
