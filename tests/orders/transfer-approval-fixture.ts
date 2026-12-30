import { createHash, generateKeyPairSync, randomUUID, sign } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// Edit the live environment. Linux reads TMPDIR from the process itself, so
// replacing the process.env object would leave tmpdir() on the shared folder.
export function setEnvironment(values:NodeJS.ProcessEnv) {
  const next={...values}
  for(const name of Object.keys(process.env))if(!(name in next))delete process.env[name]
  Object.assign(process.env,next)
}

export function issueRelease(
  parent:string,
  proof:{source:string,signer:string,head:string},
  changes:Record<string,unknown>={},
  pair=generateKeyPairSync('ed25519'),
) {
  const caseId=randomUUID()
  const directory=join(parent,caseId)
  mkdirSync(directory,{mode:0o700})
  const hash=(input:string)=>createHash('sha256').update(input,'utf8').digest('hex')
  const issued=Date.now()
  const fields={
    v:1,app:'yls',action:'resume',caseId,vault:randomUUID(),generation:2,
    manifest:hash('synthetic manifest'),pair:'AB',requester:'operator',reviewer:'reviewer',
    subject:hash(JSON.stringify([proof.source,proof.signer,proof.head])),
    issued,expires:issued+900000,...changes,
  }
  const body=JSON.stringify(fields)
  const signature=sign(null,Buffer.from(body),pair.privateKey).toString('base64url')
  const envelope=join(directory,'yls.json')
  writeFileSync(envelope,JSON.stringify({body,signature}),{flag:'wx',mode:0o600})
  return {
    directory,envelope,fields,
    env:{
      MACHINE_RELEASE_DIR:directory,
      MACHINE_RELEASE_HASH:hash(body),
      MACHINE_REVIEW_KEY:pair.publicKey.export({type:'spki',format:'pem'}).toString(),
    },
  }
}

export function issueReconciledRelease(
  parent:string,
  proof:{source:string,signer:string,head:string},
  changes:Record<string,unknown>={},
  overrides:Record<string,unknown>={},
) {
  const key=generateKeyPairSync('ed25519')
  const interruption=createHash('sha256').update(randomUUID()).digest('hex')
  const release=issueRelease(parent,proof,{interruption,...overrides},key)
  const {caseId,vault,generation,manifest,pair,issued,expires,subject}=release.fields
  const decision=join(release.directory,'reconciliation.json')
  function certify(edit:Record<string,unknown>={},signer=key) {
    const body=JSON.stringify({
      v:1,action:'reconcile',caseId,vault,generation,manifest,pair,issued,expires,
      requester:'operator',reviewer:'reviewer',interruption,
      subjects:{yls:subject,tessaras:'e'.repeat(64)},...changes,...edit,
    })
    const signature=sign(null,Buffer.from(body),signer.privateKey).toString('base64url')
    writeFileSync(decision,JSON.stringify({body,signature}),{mode:0o600})
  }
  certify()
  return {...release,decision,certify,env:{...release.env,MACHINE_RECONCILIATION_HASH:interruption}}
}
