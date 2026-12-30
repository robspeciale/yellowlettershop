import { createHash, createPublicKey, verify, type KeyObject } from 'node:crypto'
import {
  closeSync, fsyncSync, lstatSync, openSync, readFileSync, realpathSync, writeFileSync,
} from 'node:fs'
import { basename, isAbsolute, join } from 'node:path'
import { z } from 'zod'
import { requireTransfer } from './transfer-wire'
import { verifyDelayedReceipt } from './transfer-receipt'

const digest = z.string().regex(/^[a-f0-9]{64}$/)
const positive = z.number().int().safe().positive()
const common = z.object({
  v:z.literal(1),
  caseId:z.string().uuid(), vault:z.string().uuid(), generation:positive,
  manifest:digest, pair:z.enum(['AB','AC','BC']),
  requester:z.literal('operator'), reviewer:z.literal('reviewer'),
  issued:positive, expires:positive, receipt:digest.optional(),
}).strict()
const sharedFields=common.keyof().options
const body=common.extend({
  app:z.literal('yls'),action:z.literal('resume'),subject:digest,interruption:digest.optional(),
})
const reconciliation=common.extend({
  action:z.literal('reconcile'),interruption:digest,
  subjects:z.object({tessaras:digest,yls:digest}).strict(),
})
const envelope = z.object({
  body:z.string().min(1).max(2048), signature:z.string().regex(/^[a-zA-Z0-9_-]{86}$/),
}).strict()
type Subject = {source:string,signer:string,head:string}

export function recoveryEnvironment() {
  return Object.keys(process.env).some(name=>/^MACHINE_(RELEASE_|REVIEW_KEY$|RECONCILIATION_HASH$|RECEIPT_)/i.test(name))
}

function hash(text:string) {
  return createHash('sha256').update(text,'utf8').digest('hex')
}

function read(path:string) {
  const stat=lstatSync(path)
  requireTransfer(stat.isFile() && stat.nlink===1 && stat.size>0 && stat.size<=4096 && realpathSync(path)===path)
  return readFileSync(path,'utf8')
}

function signedBody(path:string,reviewer:KeyObject) {
  const message=envelope.parse(JSON.parse(read(path)))
  const signature=Buffer.from(message.signature,'base64url')
  requireTransfer(signature.toString('base64url')===message.signature &&
    verify(null,Buffer.from(message.body),reviewer,signature))
  return message.body
}

// Only the supervisor supplies the review key, case directory and digests.
// The recovered worker cannot select an approver or pass an artificial clock.
export function staffRelease(subject:Subject,peer:KeyObject) {
  const directory=z.string().min(1).parse(process.env.MACHINE_RELEASE_DIR)
  const pem=process.env.MACHINE_REVIEW_KEY
  const expected=digest.parse(process.env.MACHINE_RELEASE_HASH)
  const interruption=digest.optional().parse(process.env.MACHINE_RECONCILIATION_HASH)
  requireTransfer(process.env.NODE_ENV==='test' && isAbsolute(directory) &&
    pem && /^-----BEGIN PUBLIC KEY-----\r?\n[A-Za-z0-9+/=]+\r?\n-----END PUBLIC KEY-----\r?\n?$/.test(pem))
  const reviewer=createPublicKey(pem)
  requireTransfer(reviewer.asymmetricKeyType==='ed25519' && !reviewer.equals(peer) &&
    !reviewer.equals(createPublicKey(subject.signer)))
  const binding=hash(JSON.stringify([subject.source,subject.signer,subject.head]))
  const consumed=join(directory,'yls.used')
  const evidence=join(directory,'reconciliation.json')
  let reviewed:string|undefined

  function valid() {
    requireTransfer(process.env.NODE_ENV==='test' &&
      process.env.MACHINE_RELEASE_DIR===directory && process.env.MACHINE_REVIEW_KEY===pem &&
      process.env.MACHINE_RELEASE_HASH===expected && process.env.MACHINE_RECONCILIATION_HASH===interruption &&
      realpathSync(directory)===directory &&
      lstatSync(directory).isDirectory() && !lstatSync(join(directory,'revoked'),{throwIfNoEntry:false}))
    const message=signedBody(join(directory,'yls.json'),reviewer)
    requireTransfer(hash(message)===expected)
    const grant=body.parse(JSON.parse(message))
    const now=Date.now()
    requireTransfer(grant.caseId===basename(directory) && grant.subject===binding && grant.interruption===interruption &&
      grant.issued<=now && now<grant.expires && grant.expires-grant.issued<=15*60*1000)
    const receipt=verifyDelayedReceipt(grant,subject.head,reviewer,peer,subject.signer)
    if(interruption===undefined){
      requireTransfer(!lstatSync(evidence,{throwIfNoEntry:false}))
      return
    }
    // The supervisor checks the operator request and the independent history.
    // Pin both worker commitments even if another valid signature appears.
    const text=signedBody(evidence,reviewer)
    const decision=reconciliation.parse(JSON.parse(text))
    requireTransfer(decision.interruption===interruption && decision.subjects.yls===binding &&
      sharedFields.every(name=>grant[name]===decision[name]))
    reviewed ??= hash(text)
    requireTransfer(reviewed===hash(text))
    return receipt
  }
  valid()
  return function claim() {
    // Atomic across racing processes. A failed launch never restores a permit.
    valid()
    const fd=openSync(consumed,'wx',0o600)
    try {
      writeFileSync(fd,expected)
      fsyncSync(fd)
    } finally {
      closeSync(fd)
    }
    let active=true
    return function current() {
      requireTransfer(active)
      active=false
      const receipt=valid()
      requireTransfer(read(consumed)===expected)
      active=true
      return receipt
    }
  }
}
