import { strict as assert } from 'node:assert'
import { generateKeyPairSync, randomUUID } from 'node:crypto'
import {
  copyFileSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, it } from 'mocha'
import { staffRelease } from '@/lib/orders/transfer-approval'
import { issueReconciledRelease, issueRelease } from './transfer-approval-fixture'

describe('YLS interrupted recovery reconciliation',()=>{
  const signer=generateKeyPairSync('ed25519').publicKey.export({type:'spki',format:'pem'}).toString()
  const peer=generateKeyPairSync('ed25519').publicKey
  const proof={source:'yls-dr-123456',signer,head:'a'.repeat(64)}
  const check=()=>staffRelease(proof,peer)
  const other='0'.repeat(64)
  let original:NodeJS.ProcessEnv
  let parent:string
  let root:string
  beforeEach(()=>{
    original=process.env
    parent=realpathSync(tmpdir())
    root=mkdtempSync(join(parent,'yls-reconcile-'))
  })
  afterEach(()=>{
    process.env=original
    assert.equal(realpathSync(root),root)
    assert.equal(dirname(root),parent)
    assert.match(basename(root),/^yls-reconcile-[a-zA-Z0-9]{6}$/)
    rmSync(root,{recursive:true,maxRetries:3})
  })
  function reviewed(edit:Record<string,unknown>={},grant:Record<string,unknown>={}){
    const approved=issueReconciledRelease(root,proof,edit,grant)
    process.env={...original,NODE_ENV:'test',...approved.env}
    return approved
  }

  it('allows one worker to consume the new case once with both signed decisions',()=>{
    const record=reviewed()
    const claim=check()
    const contender=check()
    const current=claim()
    assert.throws(contender)
    current()
    assert.equal(readFileSync(join(record.directory,'yls.used'),'utf8'),record.env.MACHINE_RELEASE_HASH)
    assert.throws(()=>check()())
  })

  it('cannot remove the requirement from either the trusted setting or the app approval alone',()=>{
    reviewed()
    delete process.env.MACHINE_RECONCILIATION_HASH
    assert.throws(check)
    const ordinary=issueRelease(root,proof)
    process.env={...original,NODE_ENV:'test',...ordinary.env,MACHINE_RECONCILIATION_HASH:other}
    assert.throws(check)
    process.env.MACHINE_RECONCILIATION_HASH=''
    assert.throws(check)
    delete process.env.MACHINE_RECONCILIATION_HASH
    check()
    writeFileSync(join(ordinary.directory,'reconciliation.json'),'{}')
    assert.throws(check)
  })

  it('holds an altered evidence digest before launch, even if both signatures are valid',()=>{
    reviewed()
    process.env.MACHINE_RECONCILIATION_HASH=other
    assert.throws(check)
  })

  for(const [name,edit] of Object.entries({
    'unknown version':{v:2},'ordinary approval':{action:'resume'},'other case':{caseId:randomUUID()},
    'other vault':{vault:randomUUID()},'other generation':{generation:1},'other manifest':{manifest:other},
    'other custodian pair':{pair:'BC'},'self approval':{reviewer:'operator'},'reversed roles':{requester:'reviewer'},
    'other interval':{interruption:other},'no interruption':{interruption:undefined},
    'unexpected authorization':{force:true},'different YLS commitment':{subjects:{tessaras:other,yls:other}},
  })){
    it('holds a signed reconciliation with '+name,()=>{
      reviewed(edit)
      assert.throws(check)
    })
  }

  it('rejects missing, malformed or extra jointly reviewed subjects',()=>{
    const f=reviewed()
    for(const extra of [{},{tessaras:'malformed'},{tessaras:other,override:true}]){
      f.certify({subjects:{yls:f.fields.subject,...extra}})
      assert.throws(check)
    }
  })

  it('requires equal issue and expiry timestamps and an active release window',()=>{
    const issued=Date.now()-3000
    const expires=issued+600000
    for(const edit of [{issued:issued+1},{expires:expires-1}]){
      reviewed(edit,{issued,expires})
      assert.throws(check)
    }
    reviewed({},{issued,expires:Date.now()-1})
    assert.throws(check)
  })

  it('holds missing, damaged, unsigned, wrong-key and cross-case evidence',()=>{
    const f=reviewed()
    const saved=f.decision+'.pending'
    renameSync(f.decision,saved)
    assert.throws(check)
    for(const text of ['{','{}',JSON.stringify({body:'{}',signature:'A'.repeat(86)})]){
      writeFileSync(f.decision,text)
      assert.throws(check)
    }
    f.certify({},generateKeyPairSync('ed25519'))
    assert.throws(check)
    copyFileSync(issueReconciledRelease(root,proof).decision,f.decision)
    assert.throws(check)
    copyFileSync(saved,f.decision)
    check()()()
  })

  it('checks evidence again immediately before consumption',()=>{
    const f=reviewed()
    const claim=check()
    f.certify({generation:f.fields.generation+1})
    assert.throws(claim)
    f.certify()
    check()()()
  })

  for(const fault of ['missing file','other subject','other supervisor digest','revocation']){
    it('blocks the running worker after '+fault+' and prevents replay',()=>{
      const f=reviewed()
      const active=check()()
      active()
      const initial=readFileSync(f.decision)
      if(fault==='missing file')renameSync(f.decision,f.decision+'.lost')
      if(fault==='other subject')f.certify({subjects:{yls:f.fields.subject,tessaras:other}})
      if(fault==='other supervisor digest')process.env.MACHINE_RECONCILIATION_HASH=other
      if(fault==='revocation')writeFileSync(join(f.directory,'revoked'),'held')
      assert.throws(active)
      writeFileSync(f.decision,initial)
      process.env.MACHINE_RECONCILIATION_HASH=f.env.MACHINE_RECONCILIATION_HASH
      assert.throws(active)
      assert.throws(()=>check()())
    })
  }
})
