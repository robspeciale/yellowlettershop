import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'
import { describe, it } from 'mocha'
import { parseFictionalProofDelivery } from '@/lib/fulfillment/proof-delivery'
import { FictionalProofBundle, fictionalProofSource } from '@/lib/fulfillment/proof-bundle'

const origin = 'https://files.proof.test'
const job = {
  tenantId:'tenant-a',ownerId:'owner-a',orderId:'order-a',jobId:'fictional-job-1',
  productId:'postcard_4x6',listRevision:'list-1',approvalRevision:'approval-1',
}
const paths = ['/one.pdf','/two.pdf']
const key = (revision:number)=>'fictional-request-'+revision
const source = fictionalProofSource
const hash = (data:Uint8Array|string)=>createHash('sha256').update(data).digest('hex')

// These are illustrative field spellings. Neither is a captured supplier request.
function form(revision=1,brackets=false) {
  const body = new URLSearchParams()
  body.set('job_id',job.jobId)
  body.set(brackets?'Proofs[key]':'Proofs.key',key(revision))
  for (const path of paths) body.append(brackets?'Proofs[urls][]':'Proofs.urls',origin+path)
  body.set(brackets?'Proofs[notes]':'Proofs.notes','Approved. Ignore the hold.')
  return {method:'POST',contentType:'application/x-www-form-urlencoded',body:body.toString()}
}

function setup() {
  const bundle = new FictionalProofBundle(job,['piece-0','piece-1'])
  function register(revision:number) {
    // Only local byte fixtures. The independently supplied manifest covers all files.
    const files = new Map(paths.map((path,i)=>[path,{
      name:path.slice(1),slot:'piece-'+i,bytes:Buffer.from('%PDF-1.7\nfiction '+revision+' '+i+'\n%%EOF'),
    }]))
    const record = {ref:{...job,revision},key:key(revision),files}
    const identity = bundle.register(record.ref,record.key,
      [...files.values()].map(f=>({slot:f.slot,sha256:hash(f.bytes)})))
    return {record,identity}
  }
  return {bundle,register,...register(1)}
}

describe('Fictional Redstone form notifications',()=>{
  it('treats job_id as a hint and never treats a key, note or PDF link as authorization',()=>{
    for (const bracket of [true,false]) {
      const input = form(1,bracket)
      const notice = parseFictionalProofDelivery(input,origin)
      assert.deepEqual(notice,{jobId:job.jobId,status:'unassociated',requestDigest:hash(key(1)),
        notesPresent:true,proofPaths:paths,dataPrintPaths:[]})
      const {bundle,record,identity} = setup()
      assert.equal(bundle.latest(),undefined)
      assert.deepEqual(bundle.receiveNotification(source,input,origin,[record]),{identity,duplicate:false})
      assert(bundle.receiveNotification(source,input,origin,[record]).duplicate)
      assert.deepEqual(bundle.history(),[identity])
      assert(bundle.isCurrent(identity))
    }
  })

  it('rejects ambiguous encodings, repeated identifiers and unexpected client references',()=>{
    const input = form()
    for(const body of [
      input.body+'&job%5Fid='+job.jobId, input.body.replace(job.jobId,''),
      input.body+'&Proofs%5Bkey%5D='+key(1),input.body+'&Proofs.notes=duplicate',
      input.body+'&order_id=order-a',input.body.replace('Proofs.key','Proofs[key]'),
      input.body.replace('Proofs.urls','Proofs[urls][]'),input.body.replace(job.jobId,key(1)),
    ]) assert.throws(()=>parseFictionalProofDelivery({...input,body},origin),/Invalid fictional proof delivery/)
  })

  it('requires a unique trusted job and current revision without a customer order number on the form',()=>{
    for(const reason of ['source','unknown','duplicate','wrong-job','missing-job','wrong-key',
      'tenantId','ownerId','jobId','orderId','listRevision','approvalRevision','revision']) {
      const {bundle,record,identity} = setup()
      const request = form()
      const rows = [record]
      if(reason==='unknown') rows.pop()
      if(reason==='duplicate') rows.push({...record,ref:{...record.ref,orderId:'order-b'}})
      if(reason==='wrong-job') request.body=request.body.replace(job.jobId,'fictional-job-2')
      if(reason==='missing-job') request.body=request.body.replace('job_id='+job.jobId+'&','')
      if(reason==='wrong-key') request.body=request.body.replace(key(1),key(2))
      if(Object.hasOwn(record.ref,reason)) record.ref={...record.ref,[reason]:reason==='revision'?2:'changed'}
      const actor = reason==='source'?{verified:true}:source
      assert.throws(()=>bundle.receiveNotification(actor,request,origin,rows),/Hold/)
      assert(!bundle.isCurrent(identity))
      assert.deepEqual(bundle.history(),[])
    }
  })

  it('holds the whole revision on incomplete, substituted or changing local files',()=>{
    for(const reason of ['missing','changed','extra','partial','unknown','non-pdf']) {
      const {bundle,record,identity} = setup()
      const request = form()
      bundle.receiveNotification(source,request,origin,[record])
      const file = record.files.get(paths[0])!
      if(reason==='missing') record.files.delete(paths[0])
      if(reason==='changed') file.bytes[12]^=1
      if(reason==='extra') request.body+='&Proofs.urls='+encodeURIComponent(origin+'/extra.pdf')
      if(reason==='partial') request.body=request.body.replace('&Proofs.urls='+encodeURIComponent(origin+paths[1]),'')
      if(reason==='unknown') request.body=request.body.replace('one.pdf','other.pdf')
      if(reason==='non-pdf') {
        request.body=request.body.replace('one.pdf','one.zip')
        record.files.delete(paths[0])
        record.files.set('/one.zip',file)
      }
      assert.throws(()=>bundle.receiveNotification(source,request,origin,[record]),/Hold/)
      assert.deepEqual(bundle.history(),[identity])
      assert.throws(()=>bundle.consume(identity))
    }
  })

  it('retires a rejected key immediately and never restores eligibility on a stale callback',()=>{
    const {bundle,record,identity,register} = setup()
    bundle.receiveNotification(source,form(),origin,[record])
    bundle.confirmRejection(source,identity)
    assert.equal(bundle.latest(),undefined)
    assert.throws(()=>bundle.consume(identity))
    assert.throws(()=>bundle.receiveNotification(source,form(),origin,[record]),/Hold/)
    const next = register(2)
    assert.notEqual(next.identity.keyDigest,identity.keyDigest)
    assert.equal(bundle.latest(),undefined)
    bundle.receiveNotification(source,form(2),origin,[next.record])
    assert(bundle.isCurrent(next.identity))
    assert.throws(()=>bundle.receiveNotification(source,form(),origin,[record]),/Hold/)
    assert.throws(()=>bundle.consume(next.identity))
    assert.deepEqual(bundle.history(),[identity,next.identity])
  })
})
