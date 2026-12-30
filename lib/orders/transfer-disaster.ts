import {
  createHash, createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, randomUUID, sign, verify, type KeyObject,
} from 'node:crypto'
import { closeSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { z } from 'zod'
import { createPafLedger } from './paf-ledger'
import { digestOf, requireTransfer, type TransferContext } from './transfer-wire'
import { recoveryEnvironment, staffRelease } from './transfer-approval'

const ledgerName = z.string().regex(/^yls-paf-sim-[a-zA-Z0-9]{6}$/)
const hash = z.string().regex(/^[a-f0-9]{64}$/)
const machine = z.string().regex(/^yls-dr-[a-zA-Z0-9]{6}$/)
export const publicPem = z.string().max(256).regex(/^-----BEGIN PUBLIC KEY-----\r?\n[A-Za-z0-9+/=]+\r?\n-----END PUBLIC KEY-----\r?\n?$/)
export const recoveryProof = z.object({source:machine,signer:publicPem,head:hash}).strict()
type RecoveryProof = z.infer<typeof recoveryProof>
const binding = z.object({
  version:z.literal(1), ledger:ledgerName, signer:hash, mapping:hash, guid:z.string().uuid(), home:hash,
}).strict()
const saved = z.object({ body:z.string().max(1024), signature:z.string().regex(/^[a-zA-Z0-9_-]{86}$/) }).strict()
const transfer = z.object({ id:z.string().uuid(), binding:hash }).strict()

function keyId(key:KeyObject) {
  return digestOf(key.export({format:'pem',type:'spki'}).toString())
}
function file(path:string) {
  const meta = lstatSync(path)
  requireTransfer(meta.isFile() && meta.nlink===1 && meta.size>0 && meta.size<2048)
  return readFileSync(path)
}
function write(path:string,value:Buffer|string) {
  const fd = openSync(path,'wx',0o600)
  try {
    writeFileSync(fd,value)
    fsyncSync(fd)
  } finally {
    closeSync(fd)
  }
}
function persist(path:string,key:KeyObject,data:unknown) {
  const body = JSON.stringify(data)
  const signature = sign(null,Buffer.from(body),key).toString('base64url')
  write(path,JSON.stringify({body,signature}))
}
function checked(path:string,key:KeyObject):unknown {
  const {body,signature} = saved.parse(JSON.parse(file(path).toString('utf8')))
  const bytes = Buffer.from(signature,'base64url')
  requireTransfer(bytes.toString('base64url')===signature && verify(null,Buffer.from(body),key,bytes))
  return JSON.parse(body)
}

// The supervisor supplies the independently authenticated commitment.
// A matching but stale journal, checkpoints and witness must still hold.
function recoveredHead(folder:string,expected:string) {
  function latest() {
    requireTransfer(lstatSync(folder).isDirectory())
    const names = readdirSync(folder).sort()
    requireTransfer(names.length && names.every((name,i)=>name===String(i).padStart(8,'0')+'.json'))
    return names[names.length-1]
  }
  const digest = (name:string)=>createHash('sha256').update(file(join(folder,name))).digest('hex')
  let name = latest()
  requireTransfer(digest(name)===expected)
  return (readOnly=false)=>{
    const next = latest()
    // Keep the accepted prefix pinned while the recovered process is alive.
    requireTransfer((readOnly ? next===name : next>=name) && digest(name)===expected)
    if (next!==name) {
      name = next
      expected = digest(next)
    }
  }
}

// A private harness directory names the whole exercise. No user-supplied
// paths or private keys enter the protocol. Its three restore sets model
// separate storage, not production key custody on one machine.
export function coldAuthority(mode:'create'|'resume'|'recover',context:TransferContext,peer:KeyObject,proof?:RecoveryProof) {
  const root = resolve(tmpdir())
  requireTransfer(process.env.NODE_ENV==='test' && machine.safeParse(basename(root)).success &&
    realpathSync(root)===root && lstatSync(root).isDirectory() &&
    peer.type==='public' && peer.asymmetricKeyType==='ed25519')
  const recovery = mode==='recover' ? recoveryProof.parse(proof) : undefined
  requireTransfer(recovery ? recovery.source!==basename(root) : proof===undefined && !recoveryEnvironment())
  const authorize = recovery && staffRelease(recovery,peer)
  const witness = join(root,'witness')
  const keys = join(root,'keys')
  const locker = join(keys,'signer.p8')
  const wrapping = join(witness,'wrap.key')
  const pin = join(witness,'authority.json')
  const marker = join(witness,'transfer.json')
  // The old machine name is only signed metadata, never a filesystem path.
  const mapping = digestOf([recovery?.source ?? basename(root),context,keyId(peer)])
  if (mode==='create') {
    // A failed restore must not silently create a new signing identity.
    // ts-node may populate a compile cache before the test driver starts.
    // Linux and macOS add the user number to its name.
    requireTransfer(readdirSync(root).every(name=>/^v8-compile-cache(-\d+)?$/.test(name) && lstatSync(join(root,name)).isDirectory()))
    mkdirSync(witness,{mode:0o700})
    mkdirSync(keys,{mode:0o700})
    const ledger = basename(createPafLedger())
    const pair = generateKeyPairSync('ed25519')
    const passphrase = randomBytes(32)
    try {
      write(wrapping,passphrase)
      write(locker,pair.privateKey.export({format:'der',type:'pkcs8',cipher:'aes-256-cbc',passphrase}))
      persist(pin,pair.privateKey,{version:1,ledger,signer:keyId(pair.publicKey),mapping,guid:randomUUID(),home:digestOf(root)})
    } finally {
      passphrase.fill(0)
    }
  }
  function readIdentity() {
    requireTransfer(lstatSync(witness).isDirectory() && lstatSync(keys).isDirectory())
    const passphrase = file(wrapping)
    try {
      requireTransfer(passphrase.length===32)
      const privateKey = createPrivateKey({key:file(locker),format:'der',type:'pkcs8',passphrase})
      requireTransfer(privateKey.asymmetricKeyType==='ed25519')
      const publicKey = createPublicKey(privateKey)
      if (recovery) requireTransfer(publicKey.export({format:'pem',type:'spki'})===recovery.signer)
      const data = binding.parse(checked(pin,publicKey))
      requireTransfer(data.signer===keyId(publicKey) && data.mapping===mapping)
      requireTransfer(recovery ? data.home!==digestOf(root) : data.home===digestOf(root))
      return {privateKey,publicKey,data}
    } finally {
      passphrase.fill(0)
    }
  }
  const {privateKey,publicKey,data} = readIdentity()
  const tag = digestOf(data)
  const ledger = join(root,data.ledger)
  const checkHead = recovery && recoveredHead(join(witness,data.ledger),recovery.head)
  const checkRelease = authorize?.()
  const receipt = checkRelease?.()
  let assigned:string|undefined
  let healthy=true
  function inspect() {
    requireTransfer(healthy)
    if (receipt) healthy=false
    checkRelease?.()
    requireTransfer(digestOf(readIdentity().data)===tag)
    checkHead?.(!!receipt)
    if (!readdirSync(witness).includes('transfer.json')) {
      requireTransfer(!assigned && !receipt)
      return undefined
    }
    const entry = transfer.parse(checked(marker,publicKey))
    requireTransfer(entry.binding===tag && (!assigned || assigned===entry.id))
    assigned = entry.id
    healthy=true
    return assigned
  }
  requireTransfer(lstatSync(ledger).isDirectory())
  if (receipt || (mode!=='create' && readdirSync(ledger).length)) requireTransfer(inspect())
  function retain(id:string) {
    const current = inspect()
    if (current) requireTransfer(current===id)
    else {
      persist(marker,privateKey,transfer.parse({id,binding:tag}))
      assigned = id
    }
  }
  const delayed=receipt ? Object.freeze({receipt,inspect}) : undefined
  return {ledger,privateKey,publicKey,guid:data.guid,inspect,retain,delayed}
}
