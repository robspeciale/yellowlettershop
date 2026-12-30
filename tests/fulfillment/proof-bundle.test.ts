import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'
import { describe, it } from 'mocha'
import {
  FictionalProofBundle, FictionalProofKeys, fictionalProofSource,
  type ProofBundleFile, type ProofBundleIdentity,
} from '@/lib/fulfillment/proof-bundle'

const job = {
  tenantId:'tenant-a',ownerId:'owner-a',orderId:'order-1',jobId:'job-1',productId:'yellow-letter',
  listRevision:'list-1',approvalRevision:'approval-1',
}
const ref = (revision:number)=>({...job,revision})
const hash = (data:Uint8Array|string)=>createHash('sha256').update(data).digest('hex')
const key = (n:number)=>'fictional-key-'+n
const slots = ['letter','envelope']
// Minimal byte fixtures exercise admission only. PDF decoding belongs to the comparison tests.
const file = (slot:string,body:string,name=slot+'.pdf')=>({
  slot,name,bytes:Buffer.from('%PDF-1.7\n'+body+'\n%%EOF'),
})
const proofs = (body='offer A')=>[file('letter',body),file('envelope','address')]
const expected = (entries:ProofBundleFile[])=>entries.map(({slot,bytes})=>({slot,sha256:hash(bytes)}))
const source = fictionalProofSource

function pending() {
  const book = new FictionalProofBundle(job,slots)
  const parts = proofs()
  const identity = book.register(ref(1),key(1),expected(parts))
  return {book,identity,parts}
}

function admitted() {
  const state = pending()
  const {book,parts} = state
  assert.equal(book.receive(source,ref(1),key(1),parts,'Proofs.zip').duplicate,false)
  return state
}

describe('Redstone fictional complete proof bundles',()=>{
  it('requires separate trusted registration, a matching authenticated delivery and every file before admission',()=>{
    const none = new FictionalProofBundle(job,slots)
    assert.throws(()=>none.receive(source,ref(1),key(1),proofs()))
    for (const actor of [true,{authenticated:true},'supplier',Symbol('verified fictional proof delivery'),null]) {
      const {book,identity,parts} = pending()
      assert.equal(book.latest(),undefined)
      assert(!book.isCurrent(identity))
      assert.throws(()=>book.files(identity))
      assert.throws(()=>book.consume(identity))
      assert.throws(()=>book.receive(actor,ref(1),key(1),parts))
      assert.throws(()=>book.receive(source,ref(1),key(1),parts))
      assert.deepEqual(book.history(),[])
    }
    for (const field of Object.keys(ref(1))) {
      const {book,parts} = pending()
      const changed = {...ref(1),[field]:field==='revision'?2:'changed'}
      assert.throws(()=>book.receive(source,changed,key(1),parts))
      assert.equal(book.latest(),undefined)
      if (field!=='revision') assert.throws(()=>book.register(changed,key(2),expected(parts)))
    }
  })

  it('rejects duplicate, missing, additional or swapped slots in the lookup or callback',()=>{
    assert.throws(()=>new FictionalProofBundle(job,[]))
    assert.throws(()=>new FictionalProofBundle(job,['letter','letter']))
    const [letter,envelope] = proofs()
    for (const incomplete of [[],[letter],[letter,letter],[letter,envelope,file('extra','cover')],
      [letter,{...envelope,slot:'replacement'}]]) {
      const {book} = pending()
      assert.throws(()=>book.receive(source,ref(1),key(1),incomplete))
      assert.throws(()=>book.register(ref(2),key(2),expected(incomplete)))
      assert.deepEqual(book.history(),[])
    }
    const {book} = pending()
    assert.throws(()=>book.receive(source,ref(1),key(1),[
      {...letter,bytes:envelope.bytes},{...envelope,bytes:letter.bytes},
    ]))
    assert.equal(book.latest(),undefined)
  })

  it('checks the bytes of every revision even if filenames and sizes match, without promoting partial replacements',()=>{
    for (const index of [0,1]) {
      const {book,identity,parts} = admitted()
      const next = proofs()
      next[index].bytes[10] ^= 1
      assert.equal(parts[index].name,next[index].name)
      assert.equal(parts[index].bytes.length,next[index].bytes.length)
      assert.throws(()=>book.receive(source,ref(1),key(1),next,'Proofs.zip'))
      assert.equal(book.latest(),undefined)
      assert(!book.isCurrent(identity))
      assert.throws(()=>book.register(ref(1),key(1),expected(parts)))
      const replacement = book.register(ref(2),key(2),expected(next))
      assert.notEqual(replacement.manifestDigest,identity.manifestDigest)
      assert.equal(book.receive(source,ref(2),key(2),next,'Proofs.zip').duplicate,false)
      assert.deepEqual(book.history(),[identity,replacement])
      assert.equal(hash(book.files(identity).find(item=>item.slot===parts[index].slot)!.bytes),hash(parts[index].bytes))
      assert(book.isCurrent(replacement))
      book.register(ref(3),key(3),expected(next))
      assert.throws(()=>book.receive(source,ref(3),key(3),[next[index]],'Proofs.zip'))
      assert.equal(book.latest(),undefined)
      assert.deepEqual(book.history(),[identity,replacement])
    }
  })

  it('preserves a single history and spent key through reordered, renamed and identical resends',()=>{
    const {book,identity,parts} = admitted()
    const resent = [...parts].reverse().map(item=>({...item,name:'updated '+item.name.replace('.pdf',' MG.PDF')}))
    assert.deepEqual(book.register(ref(1),key(1),expected(resent)),identity)
    for (const attachments of [parts,resent]) {
      assert.deepEqual(book.receive(source,ref(1),key(1),attachments,'Proof  01.zip'),{identity,duplicate:true})
    }
    assert(book.isCurrent(identity))
    book.consume(identity)
    assert.equal(book.register(ref(1),key(1),expected(resent)),identity)
    assert(book.receive(source,ref(1),key(1),resent).duplicate)
    assert.equal(book.latest(),identity)
    assert(!book.isCurrent(identity))
    assert.throws(()=>book.consume(identity))
    assert.deepEqual(book.history(),[identity])
    assert.deepEqual(book.files(identity).map(item=>item.name),['envelope.pdf','letter.pdf'])
    const next = book.register(ref(2),key(2),expected(parts))
    assert.equal(next.manifestDigest,identity.manifestDigest)
    assert.notEqual(next.keyDigest,identity.keyDigest)
    assert.equal(book.latest(),undefined)
    assert.equal(book.receive(source,ref(2),key(2),parts).duplicate,false)
    assert(book.isCurrent(next))
  })

  it('supersedes immediately and holds stale, out-of-order or conflicting decisions even with plausible filenames',()=>{
    for (const conflict of ['old','other-key','suffix','incomplete','lookup','same-key']) {
      const {book,identity,parts} = admitted()
      const next = book.register(ref(3),key(3),expected(parts))
      assert.equal(book.latest(),undefined)
      assert.throws(()=>book.consume(identity))
      assert.throws(()=>book.consume(next))
      assert(!book.receive(source,ref(3),key(3),parts).duplicate)
      assert(book.isCurrent(next))
      if (conflict==='lookup') assert.throws(()=>book.register(ref(2),key(2),expected(parts)))
      else if (conflict==='same-key') assert.throws(()=>book.register(ref(4),key(3),expected(parts)))
      else if (conflict==='old') assert.throws(()=>book.receive(source,ref(1),key(1),parts))
      else if (conflict==='other-key') assert.throws(()=>book.receive(source,ref(3),key(2),parts))
      else if (conflict==='incomplete') assert.throws(()=>book.register(ref(4),key(4),expected(parts.slice(0,1))))
      else assert.throws(()=>book.receive(source,ref(2),key(2),parts.map(row=>({...row,name:row.slot+' ZZZ.pdf'}))))
      assert(!book.isCurrent(next))
      assert.equal(book.latest(),undefined)
      assert.throws(()=>book.consume(next))
    }
  })

  it('distinguishes a package label from unsupported archives, non-PDF bytes and unsafe names',()=>{
    for (const part of [file('letter','archive','proofs.zip'),file('letter','path','../letter.pdf'),
      {...file('letter','archive'),bytes:Buffer.from('PK\x03\x04fake-archive')},
      {...file('letter','empty'),bytes:Buffer.alloc(0)}]) {
      const book = new FictionalProofBundle(job,['letter'])
      book.register(ref(1),key(1),expected([part]))
      assert.throws(()=>book.receive(source,ref(1),key(1),[part],'Proofs.zip'))
      assert.deepEqual(book.history(),[])
    }
  })

  it('isolates immutable identities and copied evidence from caller mutations without recording reusable keys',()=>{
    const scope = {...job}
    const required = [...slots]
    const book = new FictionalProofBundle(scope,required)
    const parts = proofs()
    const entries = expected(parts)
    const identity = book.register(ref(1),key(1),entries)
    scope.jobId='changed'
    required.pop()
    entries[0].sha256=hash('wrong')
    book.receive(source,ref(1),key(1),parts)
    assert.equal(identity.keyDigest,hash(key(1)))
    const before = book.files(identity)
    const bytes = before[0].bytes.slice()
    before[0].bytes.fill(0)
    parts[1].bytes.fill(0)
    assert.deepEqual(book.files(identity)[0].bytes,bytes)
    assert(Object.isFrozen(identity) && Object.isFrozen(book.history()) && Object.isFrozen(before[0]))
    for (const field of Object.keys(identity)) {
      const fake = {...identity,[field]:'tampered'} as ProofBundleIdentity
      assert(!book.isCurrent(fake))
      assert.throws(()=>book.files(fake))
      assert.throws(()=>book.consume(fake))
    }
    assert(!JSON.stringify([book,book.latest(),book.history(),before]).includes(key(1)))
    assert(book.isCurrent(identity))
  })

  it('blocks duplicate controllers and a key reused on a different job in the same exercise',()=>{
    const keys = new FictionalProofKeys()
    const first = new FictionalProofBundle(job,slots,keys)
    first.startReview()
    assert.throws(()=>first.startReview())
    assert.throws(()=>new FictionalProofBundle(job,slots,keys))
    const sibling = {...job,jobId:'other-job',tenantId:'tenant-b'}
    const other = new FictionalProofBundle(sibling,slots,keys)
    const identity = first.register(ref(1),key(1),expected(proofs()))
    first.receive(source,ref(1),key(1),proofs())
    assert.throws(()=>other.register({...sibling,revision:1},key(1),expected(proofs())))
    assert(!first.isCurrent(identity))
    assert.equal(first.latest(),undefined)
    assert.equal(other.latest(),undefined)
    assert.throws(()=>other.register({...sibling,revision:1},'untrusted-key',expected(proofs())))
  })
})
