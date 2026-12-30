import { strict as assert } from 'node:assert'
import { createHash, generateKeyPairSync, randomUUID, sign } from 'node:crypto'
import { basename, join } from 'node:path'
import { readFileSync, readdirSync } from 'node:fs'
import { issueReconciledRelease } from './transfer-approval-fixture'

export const hash=(text:string|Buffer)=>createHash('sha256').update(text).digest('hex')
export const digest=(data:unknown)=>hash(JSON.stringify(data))
export const pair=()=>generateKeyPairSync('ed25519')
export type Pair=ReturnType<typeof pair>
export const pem=(key:Pair)=>key.publicKey.export({type:'spki',format:'pem'}).toString()
export type Proof={source:string,head:string,signer:string}

export function restored(root:string,ledger:string,signer:string,source:string) {
  const directory=join(root,'witness',basename(ledger))
  const last=readdirSync(directory).sort().at(-1)
  assert(last)
  return {source,signer,head:hash(readFileSync(join(directory,last)))}
}

export function issueReceipt(
  root:string, proof:Proof, edit:Record<string,unknown>={},
  options:{
    key?:Pair, signWith?:Pair, issue?:Record<string,unknown>, decision?:Record<string,unknown>,
    alterBody?:(text:string)=>string, alterProof?:(text:string)=>string,
  }={},
) {
  const key=options.key ?? pair()
  const vault=randomUUID()
  const generation=3
  const issued=Date.now()-1000
  const fields={
    v:1,action:'confirm-existing',vault,generation,attempt:randomUUID(),assignment:digest('assignment'),
    result:digest('result'),head:proof.head,observed:issued-5000,issued:issued-1000,...edit,
  }
  const text=JSON.stringify(fields)
  const body=options.alterBody?.(text) ?? text
  const signature=sign(null,Buffer.from(body),(options.signWith ?? key).privateKey).toString('base64url')
  const envelope=JSON.stringify({body,signature})
  const raw=options.alterProof?.(envelope) ?? envelope
  const receipt=digest([pem(key),raw])
  const release=issueReconciledRelease(root,proof,
    {receipt,...options.decision},{receipt,vault,generation,issued,expires:issued+900000,...options.issue})
  return {
    ...release,fields,
    env:{...release.env,MACHINE_RECEIPT_KEY:pem(key),MACHINE_RECEIPT_PROOF:raw},
  }
}
