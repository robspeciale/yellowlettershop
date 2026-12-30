// Offline exercise only. A fictional lookup establishes identity. A callback cannot register a job.
import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { parseFictionalProofDelivery } from './proof-delivery'

export const fictionalProofSource = Symbol('verified fictional proof delivery')

const id = z.string().regex(/^[A-Za-z0-9_.-]{1,128}$/)
const scope = z.object({
  tenantId:id, ownerId:id, orderId:id, jobId:id, productId:id, listRevision:id, approvalRevision:id,
}).strict()
const reference = scope.extend({revision:z.number().int().safe().positive()})
const slotList = z.array(id).min(1).max(64)
const manifest = z.array(z.object({slot:id,sha256:z.string().regex(/^[a-f0-9]{64}$/)}).strict()).min(1).max(64)
const label = z.string().min(1).max(255).regex(/^[^/\\:\x00-\x1f\x7f]+$/)
const files = z.array(z.object({
  slot:id, name:label.regex(/\.pdf$/i), bytes:z.instanceof(Uint8Array),
}).strict()).min(1).max(64)

export type ProofBundleScope = Readonly<z.infer<typeof scope>>
export type ProofBundleRevision = Readonly<z.infer<typeof reference>>
export type ProofBundleIdentity = Readonly<ProofBundleRevision & {manifestDigest:string; keyDigest:string}>
export type ProofBundleFile = Readonly<z.infer<typeof files>[number]>
export type VerifiedProofFile = Readonly<ProofBundleFile & {sha256:string}>
type FictionalLookup = Readonly<{
  ref:ProofBundleRevision
  key:string
  files:ReadonlyMap<string,ProofBundleFile>
}>
type SlotDigest = Readonly<z.infer<typeof manifest>[number]>
type Admission = {identity:ProofBundleIdentity; files:VerifiedProofFile[]; packageLabel?:string}

function requireMatch(ok:unknown):asserts ok {
  if (!ok) throw Error('Hold the fictional proof bundle for review')
}

const hash = (value:Uint8Array|string)=>createHash('sha256').update(value).digest('hex')

function keyHash(key:string) {
  requireMatch(typeof key==='string' && /^fictional-[A-Za-z0-9_-]{1,120}$/.test(key))
  return hash(key)
}

function sorted<T extends {slot:string}>(items:T[]) {
  return items.sort((a,b)=>a.slot<b.slot ? -1 : a.slot>b.slot ? 1 : 0)
}

// A shared registry models one exercise. Starting a fresh process is not a recovery mechanism.
export class FictionalProofKeys {
  readonly #jobs = new Set<string>()
  readonly #used = new Map<string,()=>void>()
  readonly #receipts = new Map<string,{decisionId:string; hold:()=>void}>()

  claimReceipt(receiptId:string,decisionId:string,hold:()=>void) {
    const prior = this.#receipts.get(receiptId)
    if (!prior) this.#receipts.set(receiptId,{decisionId,hold})
    else if (prior.decisionId!==decisionId) {
      prior.hold()
      hold()
      throw Error('Conflicting fictional receipt')
    }
  }

  claimJob(jobId:string) {
    requireMatch(!this.#jobs.has(jobId))
    this.#jobs.add(jobId)
  }

  claimKey(digest:string,hold:()=>void) {
    const prior = this.#used.get(digest)
    if (prior) {
      prior()
      throw Error('Fictional proof key already used')
    }
    this.#used.set(digest,hold)
  }
}

export class FictionalProofBundle {
  readonly #scope:ProofBundleScope
  readonly #slots:string[]
  readonly #keys:FictionalProofKeys
  readonly #history = new Map<number,Admission>()
  #registered?:ProofBundleIdentity
  #held = false
  #consumed = false
  #started = false

  constructor(job:ProofBundleScope,requiredSlots:readonly string[],keys = new FictionalProofKeys()) {
    this.#scope = scope.parse(job)
    this.#slots = slotList.parse(requiredSlots).sort()
    requireMatch(new Set(this.#slots).size===this.#slots.length)
    this.#keys = keys
    keys.claimJob(this.#scope.jobId)
  }

  startReview() {
    requireMatch(!this.#started)
    this.#started = true
  }

  #match(input:ProofBundleRevision) {
    const ref = reference.parse(input)
    const {revision,...job} = ref
    requireMatch(isDeepStrictEqual(this.#scope,job))
    return {...job,revision}
  }

  #digest(slots:SlotDigest[]) {
    const sortedSlots = sorted(slots)
    requireMatch(isDeepStrictEqual(sortedSlots.map(item=>item.slot),this.#slots))
    return hash(JSON.stringify(sortedSlots.map(({slot,sha256})=>[slot,sha256])))
  }

  // Trusted lookup only. Supersede the old key here, before any replacement bytes arrive.
  register(input:ProofBundleRevision,key:string,expected:readonly SlotDigest[]):ProofBundleIdentity {
    try {
      const ref = this.#match(input)
      const keyDigest = keyHash(key)
      const identity = Object.freeze({...ref,manifestDigest:this.#digest(manifest.parse(expected)),keyDigest})
      const prior = this.#registered
      if (prior && isDeepStrictEqual(identity,prior) && !this.#held) return prior
      requireMatch(!prior || ref.revision>prior.revision)
      this.#keys.claimKey(keyDigest,()=>{
        if (this.#registered?.keyDigest===keyDigest) this.#held = true
      })
      this.#registered = identity
      this.#held = false
      this.#consumed = false
      return identity
    } catch {
      this.#held = true
      throw Error('Verify the fictional job, newer revision, complete manifest and unused key')
    }
  }

  // The form has no trusted order number or revision. Require one independently
  // verified lookup for this job and use local bytes only. Never fetch a link.
  receiveNotification(source:unknown,form:unknown,origin:string,lookup:readonly FictionalLookup[]) {
    try {
      requireMatch(source===fictionalProofSource && lookup.length===1)
      const notice = parseFictionalProofDelivery(form,origin)
      const {ref,key,files} = lookup[0]
      requireMatch(notice.jobId===this.#scope.jobId && notice.requestDigest===keyHash(key))
      requireMatch(!notice.dataPrintPaths.length && notice.proofPaths.length===files.size)
      const attachments = notice.proofPaths.map(path=>{
        const file = files.get(path)
        requireMatch(file && /\.pdf$/i.test(path))
        return file
      })
      return this.receive(source,ref,key,attachments)
    } catch {
      this.#held = true
      throw Error('Hold the fictional proof notification for review')
    }
  }

  // Simulate a separately verified rejection, never a decision inferred from notes.
  // Only a newer registered revision with an unused key may leave this hold.
  confirmRejection(source:unknown,identity:ProofBundleIdentity) {
    const matched = source===fictionalProofSource && this.isCurrent(identity)
    this.#held = true
    requireMatch(matched)
  }

  // A ZIP label is historical metadata for already separated mock files. No archive is opened.
  // The independent comparator must still decode and compare every admitted PDF.
  receive(source:unknown,input:ProofBundleRevision,key:string,attachments:readonly ProofBundleFile[],packageLabel?:string) {
    try {
      const identity = this.#registered
      requireMatch(source===fictionalProofSource && !this.#held && identity)
      const ref = this.#match(input)
      requireMatch(ref.revision===identity.revision && keyHash(key)===identity.keyDigest)
      if (packageLabel!==undefined) requireMatch(!label.parse(packageLabel).includes(key))
      let total = 0
      const verified = files.parse(attachments).map(({slot,name,bytes})=>{
        total += bytes.byteLength
        requireMatch(total<=64*1024*1024 && !name.includes(key))
        const copy = new Uint8Array(bytes)
        requireMatch(Buffer.from(copy.subarray(0,5)).toString('latin1')==='%PDF-')
        return {slot,name,bytes:copy,sha256:hash(copy)}
      })
      requireMatch(this.#digest(verified)===identity.manifestDigest)
      const duplicate = this.#history.has(identity.revision)
      if (!duplicate) this.#history.set(identity.revision,{identity,files:verified,packageLabel})
      return {identity,duplicate}
    } catch {
      this.#held = true
      throw Error('Hold the fictional proof bundle for review')
    }
  }

  // A consumed revision remains observable for receipt reconciliation, never for another decision.
  latest():ProofBundleIdentity|undefined {
    const ref = this.#registered
    return ref && !this.#held ? this.#history.get(ref.revision)?.identity : undefined
  }

  isCurrent(identity:ProofBundleIdentity) {
    const current = this.latest()
    return !!current && !this.#consumed && isDeepStrictEqual(current,identity)
  }

  consume(identity:ProofBundleIdentity) {
    requireMatch(this.isCurrent(identity))
    this.#consumed = true
  }

  claimReceipt(receiptId:string,decisionId:string,hold:()=>void) {
    this.#keys.claimReceipt(receiptId,decisionId,hold)
  }

  history():readonly ProofBundleIdentity[] {
    return Object.freeze([...this.#history.values()].map(item=>item.identity))
  }

  files(identity:ProofBundleIdentity):readonly VerifiedProofFile[] {
    const admitted = this.#history.get(identity.revision)
    requireMatch(admitted && isDeepStrictEqual(admitted.identity,identity))
    return Object.freeze(admitted.files.map(file=>Object.freeze({...file,bytes:file.bytes.slice()})))
  }
}
