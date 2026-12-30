import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, it } from 'mocha'
import { staffRelease } from '@/lib/orders/transfer-approval'
import { verifyDelayedReceipt } from '@/lib/orders/transfer-receipt'
import { digest, issueReceipt, pair, pem } from './transfer-receipt-fixture'
import { issueReconciledRelease } from './transfer-approval-fixture'

describe('Independent late validation receipt authority',()=>{
  let original:NodeJS.ProcessEnv
  let root:string
  let parent:string
  const peer=pair()
  const yls=pair()
  const proof={source:'yls-dr-abcdef',head:digest('head'),signer:pem(yls)}
  const release=()=>staffRelease(proof,peer.publicKey)
  beforeEach(()=>{
    original=process.env
    parent=realpathSync(tmpdir())
    root=mkdtempSync(join(parent,'yls-delayed-'))
    process.env={...original,NODE_ENV:'test'}
  })
  afterEach(()=>{
    process.env=original
    assert.equal(realpathSync(root),root)
    assert.equal(dirname(root),parent)
    assert.match(basename(root),/^yls-delayed-[A-Za-z0-9]{6}$/)
    rmSync(root,{recursive:true,maxRetries:3})
  })
  function denied(record:ReturnType<typeof issueReceipt>){
    process.env={...process.env,...record.env}
    assert.throws(()=>release()())
    assert(!existsSync(join(record.directory,'yls.used')))
  }
  it('authorizes only the original reviewed receipt once across contenders',()=>{
    const record=issueReceipt(root,proof)
    process.env={...process.env,...record.env}
    const a=release()
    const b=release()
    const inspect=a()
    assert.throws(b)
    assert.deepEqual(inspect(),record.fields)
    assert.throws(()=>release()())
  })
  for(const [name,change] of Object.entries({
    'unknown version':{v:2},'wrong decision':{action:'new'},'wrong head':{head:digest('older')},
    'wrong vault':{vault:randomUUID()},'wrong generation':{generation:2},'missing attempt':{attempt:undefined},
    'malformed assignment':{assignment:'x'},'malformed result':{result:'x'},'extra field':{extra:'x'},
    'future observation':{observed:Date.now()+86400000},'late issue':{issued:Date.now()+86400000},
    'unsafe clock':{issued:Number.MAX_SAFE_INTEGER+1},'empty observation':{observed:0},
  })) it('blocks a signed record with '+name,()=>denied(issueReceipt(root,proof,change)))

  it('requires distinct application, reviewer and receipt keys and a valid signature',()=>{
    for (const key of [yls,peer]) denied(issueReceipt(root,proof,{},{key}))
    denied(issueReceipt(root,proof,{},{signWith:pair()}))
    const witness=pair()
    const {env,fields}=issueReceipt(root,proof,{},{key:witness})
    process.env={...process.env,...env}
    const grant={
      caseId:randomUUID(),vault:fields.vault,generation:fields.generation,issued:Date.now(),
      receipt:digest([env.MACHINE_RECEIPT_KEY,env.MACHINE_RECEIPT_PROOF]),
      interruption:env.MACHINE_RECONCILIATION_HASH,
    }
    const check=(reviewer=pair())=>verifyDelayedReceipt(grant,proof.head,reviewer.publicKey,peer.publicKey,proof.signer)
    assert.deepEqual(check(),fields)
    assert.throws(()=>check(witness))
    assert.throws(()=>verifyDelayedReceipt({...grant,interruption:undefined},proof.head,
      pair().publicKey,peer.publicKey,proof.signer))
    assert.throws(()=>verifyDelayedReceipt({...grant,caseId:fields.attempt},proof.head,
      pair().publicKey,peer.publicKey,proof.signer))
  })
  it('blocks ambiguous encodings even with matching reviewed bytes',()=>{
    denied(issueReceipt(root,proof,{},{alterBody:text=>' '+text}))
    denied(issueReceipt(root,proof,{},{alterProof:text=>text+' '}))
    denied(issueReceipt(root,proof,{},{alterBody:text=>text.replace('{','{"v":0,')}))
    denied(issueReceipt(root,proof,{},{alterProof:text=>text.replace('{','{"body":"other",')}))
  })
  it('requires matching commitments on both signed decisions and the external record',()=>{
    for(const receipt of [undefined,digest('different')]){
      denied(issueReceipt(root,proof,{},{issue:{receipt}}))
      denied(issueReceipt(root,proof,{},{decision:{receipt}}))
    }
    const record=issueReceipt(root,proof)
    for(const parts of [{},{MACHINE_RECEIPT_PROOF:record.env.MACHINE_RECEIPT_PROOF},
      {MACHINE_RECEIPT_KEY:record.env.MACHINE_RECEIPT_KEY}]){
      process.env={...original,NODE_ENV:'test',...record.env}
      delete process.env.MACHINE_RECEIPT_PROOF
      delete process.env.MACHINE_RECEIPT_KEY
      Object.assign(process.env,parts)
      assert.throws(release)
    }
    const ordinary=issueReconciledRelease(root,proof)
    process.env={...original,NODE_ENV:'test',...record.env,...ordinary.env}
    assert.throws(release)
  })
  for(const field of ['MACHINE_RECEIPT_KEY','MACHINE_RECEIPT_PROOF'] as const){
    it('blocks loss of '+field+' through the running worker lifetime',()=>{
      const {env}=issueReceipt(root,proof)
      process.env={...process.env,...env}
      const inspect=release()()
      inspect()
      delete process.env[field]
      assert.throws(inspect)
      process.env[field]=env[field]
      assert.throws(inspect)
    })
  }
})
