import { strict as assert } from 'node:assert'
import { generateKeyPairSync, randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, it } from 'mocha'
import { staffRelease } from '@/lib/orders/transfer-approval'
import { issueRelease } from './transfer-approval-fixture'

describe('YLS independent recovery approval',()=>{
  const source=generateKeyPairSync('ed25519')
  const peer=generateKeyPairSync('ed25519')
  const proof={source:'yls-dr-123456',signer:source.publicKey.export({type:'spki',format:'pem'}).toString(),head:'d'.repeat(64)}
  let original:NodeJS.ProcessEnv
  let root:string
  let parent:string
  beforeEach(()=>{
    original=process.env
    parent=realpathSync(tmpdir())
    root=mkdtempSync(join(parent,'yls-permit-'))
  })
  afterEach(()=>{
    process.env=original
    assert.equal(realpathSync(root),root)
    assert.equal(dirname(root),parent)
    assert.match(basename(root),/^yls-permit-[a-zA-Z0-9]{6}$/)
    rmSync(root,{recursive:true,maxRetries:3})
  })
  function issue(changes:Record<string,unknown>={},key?:typeof source) {
    const result=issueRelease(root,proof,changes,key)
    process.env={...original,NODE_ENV:'test',...result.env}
    return result
  }
  const authorize=()=>staffRelease(proof,peer.publicKey)

  for(const pair of ['AB','AC','BC']){
    it('lets one worker claim the exact '+pair+' approval once',()=>{
      const {env,directory}=issue({pair})
      const first=authorize()
      const second=authorize()
      const active=first()
      assert.throws(second)
      assert.throws(()=>authorize()())
      active()
      assert.equal(readFileSync(join(directory,'yls.used'),'utf8'),env.MACHINE_RELEASE_HASH)
    })
  }

  it('holds omitted supervisor settings, relative paths and non-test environments',()=>{
    const {env}=issue()
    for(const name of Object.keys(env)){
      process.env={...original,NODE_ENV:'test',...env}
      delete process.env[name]
      assert.throws(authorize)
    }
    process.env={...original,NODE_ENV:'test',...env,MACHINE_RELEASE_DIR:basename(env.MACHINE_RELEASE_DIR)}
    assert.throws(authorize)
    process.env={...original,NODE_ENV:'production',...env}
    assert.throws(authorize)
  })

  it('accepts neither app signer as the independent staff reviewer',()=>{
    for(const key of [peer,source]){
      issue({},key)
      assert.throws(authorize)
    }
  })

  for(const [name,change] of Object.entries({
    'self approval':{reviewer:'operator'},'wrong requester':{requester:'reviewer'},
    'other app':{app:'tessaras'},'other purpose':{action:'spend'},
    'different case':{caseId:randomUUID()},'invalid vault':{vault:'unknown'},'wrong subject':{subject:'0'.repeat(64)},
    'invalid generation':{generation:0},'missing digest':{manifest:undefined},
    'duplicated custodian':{pair:'AA'},'extra attribute':{override:true},
  })){
    it('holds a signed grant with '+name,()=>{
      issue(change)
      assert.throws(authorize)
    })
  }

  it('binds the exact original source, signer and transaction commitment',()=>{
    issue()
    for(const change of [{source:'yls-dr-654321'},{signer:peer.publicKey.export({format:'pem',type:'spki'}).toString()},
      {head:'a'.repeat(64)}]){
      assert.throws(()=>staffRelease({...proof,...change},peer.publicKey))
    }
  })

  it('rejects substitution of the approval even with a valid signature and matching subject',()=>{
    const key=generateKeyPairSync('ed25519')
    const a=issue({},key)
    const claim=authorize()
    const b=issue({caseId:basename(a.directory),generation:3},key)
    process.env={...original,NODE_ENV:'test',...a.env}
    writeFileSync(a.envelope,readFileSync(b.envelope))
    assert.throws(authorize)
    assert.throws(claim)
  })

  it('checks the signature, pinned key and strict envelope',()=>{
    const {envelope,env}=issue()
    process.env.MACHINE_REVIEW_KEY=generateKeyPairSync('ed25519').publicKey.export({format:'pem',type:'spki'}).toString()
    assert.throws(authorize)
    process.env.MACHINE_REVIEW_KEY=env.MACHINE_REVIEW_KEY
    const value=JSON.parse(readFileSync(envelope,'utf8')) as {body:string,signature:string}
    for(const edit of [{signature:'A'.repeat(86)},{signature:value.signature+'='},{override:true}]){
      writeFileSync(envelope,JSON.stringify({...value,...edit}))
      assert.throws(authorize)
    }
  })

  it('uses the real release clock, with an exclusive expiry and a maximum of fifteen minutes',()=>{
    const now=Date.now
    const issued=now()
    const expires=issued+900000
    try{
      Date.now=()=>issued
      issue({issued:issued+1,expires})
      assert.throws(authorize)
      issue({issued,expires:expires+1})
      assert.throws(authorize)
      issue({issued,expires})
      const current=authorize()()
      Date.now=()=>expires-1
      current()
      Date.now=()=>expires
      assert.throws(current)
      assert.throws(authorize)
      Date.now=()=>issued
      assert.throws(current)
    } finally {
      Date.now=now
    }
  })

  it('rejects a revocation between verification and the exclusive claim',()=>{
    const {directory}=issue()
    const claim=authorize()
    writeFileSync(join(directory,'revoked'),'')
    assert.throws(claim)
    assert.throws(authorize)
  })

  for(const name of ['yls.json','yls.used']){
    it('holds the open worker after losing '+name+' even when the file reappears',()=>{
      const {directory}=issue()
      const current=authorize()()
      current()
      const path=join(directory,name)
      renameSync(path,path+'.saved')
      assert.throws(current)
      renameSync(path+'.saved',path)
      assert.throws(current)
      assert.throws(()=>authorize()())
    })

    it('disables the active worker when '+name+' changes',()=>{
      const {directory}=issue()
      const current=authorize()()
      writeFileSync(join(directory,name),'0'.repeat(64))
      assert.throws(current)
    })
  }
})
