import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'
import { PDFDocument } from 'pdf-lib'
import { before, describe, it } from 'mocha'
import { FictionalProofBundle, FictionalProofKeys, fictionalProofSource } from '@/lib/fulfillment/proof-bundle'
import { FictionalBundleReview, type FictionalEligibility } from '@/lib/fulfillment/proof-bundle-review'
import type { ProofPage } from '@/lib/fulfillment/proof-comparison'

const hash = (data:string|Uint8Array)=>createHash('sha256').update(data).digest('hex')
const approvedCsv = 'First,Last,address,address2,City,State,zip,Company\nRobin,Example,1 Test St,,Boston,MA,02108,\n'
const scope = {tenantId:'test-team',ownerId:'test-owner',orderId:'test-order',jobId:'test-job',
  productId:'postcard_4x6',approvalRevision:'test-approval',listRevision:hash(approvedCsv)}
const owner = 'fictional-owner'
const ok:FictionalEligibility = {customerApprovalValid:true,captureConfirmed:true,orderReceiptVerified:true,
  heldAtPrinter:true,listCurrent:true,productionEligible:true,cancelled:false,refunded:false,
  disputed:false,excluded:false,approvalsStopped:false}
const slots = ['piece-a','piece-b']
const bytes = new Map<string,Uint8Array>()
const fixture = (label:string)=>Uint8Array.from(bytes.get(label)!)

// Geometry is parsed by the real comparator. This deterministic decoder isolates the
// review state machine. The separate rendered PDF exercise checks actual pixels.
async function decode(data:Uint8Array):Promise<ProofPage[]> {
  const label = [...bytes].find(([,value])=>hash(data)===hash(value))?.[0]
  if (!label) throw Error('Unknown test file')
  const run = (value:string,x:number,y:number)=>({value,x,y,width:32,height:9,font:'Helvetica'})
  const side = (value:string)=>({width:1008,height:720,images:0,text:[run(value,64,280)],
    pixels:new Uint8Array(1008*720*4).fill(255)})
  const front = side(label==='wrong'?'Wrong offer':'Test offer')
  const back = side('Return address')
  if (label!=='original') {
    back.text.push(run('POSTAGE',400,275),run('Robin Example',205,144),run('1 Test St',205,124),run('Boston MA 02108',205,104))
    for (const [x,y] of [[400,275],[205,144],[205,75]]) back.pixels[((720-2*y)*1008+x*2)*4]=0
  }
  return [front,back]
}

function setup(job=scope,keys=new FictionalProofKeys()) {
  const bundle = new FictionalProofBundle(job,slots,keys)
  const originals = slots.map(slot=>({slot,approvedCsv,original:fixture('original').slice(),decode,
    originalSha256:hash(fixture('original')),expectedMergedPdf:fixture('expected').slice(),expectedSha256:hash(fixture('expected'))}))
  const controller = new FictionalBundleReview(bundle,job,owner,originals)
  const prepare = (revision:number,a='correct',b='correct')=>{
    const files = slots.map((slot,i)=>({slot,bytes:fixture(i?b:a),name:slot+'.pdf'}))
    const ref = {...job,revision}
    const key = 'fictional-'+job.jobId+'-revision-'+revision
    const identity = bundle.register(ref,key,files.map(f=>({slot:f.slot,sha256:hash(f.bytes)})))
    const deliver = (attachments=files)=>bundle.receive(fictionalProofSource,ref,key,attachments,'Proofs.zip')
    return {identity,deliver,files}
  }
  return {controller,bundle,prepare,originals}
}

describe('Offline proof bundle decisions',()=>{
  before(async()=>{
    for (const name of ['original','expected','correct','wrong','partial']) {
      const pdf = await PDFDocument.create()
      pdf.setTitle(name)
      for (let i=0;i<(name==='partial'?1:2);i++) {
        const p = pdf.addPage([504,360])
        p.setTrimBox(36,36,432,288)
        p.setBleedBox(27,27,450,306)
      }
      bytes.set(name,await pdf.save())
    }
  })

  it('requires confirmed capture, a manual written receipt and a separate portal receipt for every exact file',async()=>{
    const {controller,bundle,prepare,originals} = setup()
    const {identity} = prepare(1).deliver()
    originals[0].original.fill(0)
    originals[1].expectedMergedPdf.fill(0)
    assert.throws(()=>controller.decide('written',identity,owner,ok))
    const review = await controller.review(identity)
    assert.equal(review.files.length,2)
    assert.equal(review.state,'matched')
    assert.throws(()=>controller.decide('portal',identity,owner,ok))
    assert.throws(()=>controller.decide('written',identity,'fictional-other',ok))
    const blocked = Object.entries(ok).map(([name,value])=>({...ok,[name]:!value}))
    for (const fail of blocked) assert.throws(()=>controller.decide('written',identity,owner,fail))
    const written = controller.decide('written',identity,owner,ok)
    assert(!bundle.isCurrent(identity))
    assert(controller.snapshot(ok).awaitingReceipt)
    assert.throws(()=>controller.decide('written',identity,owner,ok))
    assert.throws(()=>controller.decide('portal',identity,owner,ok))
    for (const name of Object.keys(identity)) {
      const other = {...identity,[name]:'other'}
      assert.throws(()=>controller.reconcile({...written,identity:other},'fictional-receipt'))
    }
    assert.throws(()=>controller.reconcile({...written,kind:'portal'},'fictional-receipt'))
    assert.throws(()=>controller.reconcile({...written,decisionId:'wrong'},'fictional-receipt'))
    controller.reconcile(written,'fictional-written')
    controller.reconcile(written,'fictional-written')
    assert(controller.snapshot(ok).written)
    assert(!controller.snapshot(ok).simulationComplete)
    for (const fail of blocked) assert.throws(()=>controller.decide('portal',identity,owner,fail))
    const portal = controller.decide('portal',identity,owner,ok)
    assert(!controller.snapshot(ok).simulationComplete)
    assert.throws(()=>controller.decide('portal',identity,owner,ok))
    controller.reconcile(portal,'fictional-portal')
    assert(controller.snapshot(ok).simulationComplete)
    assert.equal(controller.snapshot(ok).productionReleased,false)
    for (const fail of blocked) assert(!controller.snapshot(fail).simulationComplete)
    const clone = controller.snapshot(ok)
    clone.reviews.length = 0
    assert.equal(controller.snapshot(ok).reviews.length,1)
    assert.throws(()=>controller.reconcile(portal,'fictional-replacement'))
    assert(!controller.snapshot(ok).simulationComplete)
  })

  it('compares admitted revisions in order, once, even across replays or a delayed rendering',async()=>{
    const {controller,prepare} = setup()
    const first = prepare(1,'wrong')
    const one = first.deliver().identity
    assert(first.deliver().duplicate)
    const slow = controller.review(one)
    const next = prepare(2,'wrong','partial').deliver().identity
    const [before,after] = await Promise.all([slow,controller.review(next)])
    assert.equal(before.state,'correction')
    assert.equal(after.state,'manual-review')
    assert(after.files.every(file=>!file.changes))
    assert.throws(()=>controller.decide('written',next,owner,ok))
    await assert.rejects(controller.review(one))
    const three = prepare(3).deliver().identity
    const [clean,replay] = await Promise.all([controller.review(three),controller.review(three)])
    assert.deepEqual(clean,replay)
    assert(clean.files[0].changes!.resolved.length)
    assert(!clean.files[1].changes!.resolved.length)
    const four = prepare(4,'wrong','wrong').deliver().identity
    const issue = await controller.review(four)
    assert(issue.files[0].changes!.reintroduced.length)
    assert(issue.files[1].changes!.introduced.length)
    assert.equal(controller.snapshot(ok).reviews.length,4)
    for (const ref of [one,three,four]) assert.throws(()=>controller.decide('written',ref,owner,ok))
  })

  it('holds a stale receipt, interrupted approval or incomplete replacement instead of repeating a decision',async()=>{
    const {controller,prepare} = setup()
    const one = prepare(1).deliver().identity
    await controller.review(one)
    const decision = controller.decide('written',one,owner,ok)
    const next = prepare(2)
    assert.throws(()=>next.deliver(next.files.slice(1)))
    await assert.rejects(controller.review(next.identity))
    assert(!controller.snapshot(ok).simulationComplete)
    controller.reconcile(decision,'fictional-late')
    const latest = prepare(3).deliver().identity
    await controller.review(latest)
    assert(!controller.snapshot(ok).written)
    assert.throws(()=>controller.decide('portal',one,owner,ok))
    assert.throws(()=>controller.decide('portal',latest,owner,ok))
    assert.throws(()=>controller.decide('written',latest,owner,ok))
    assert(!controller.snapshot(ok).simulationComplete)
  })

  it('withdraws simulated completion at registration, before replacement proofs arrive',async()=>{
    const {controller,prepare} = setup()
    const first = prepare(1)
    first.deliver()
    await controller.review(first.identity)
    for (const kind of ['written','portal'] as const) {
      controller.reconcile(controller.decide(kind,first.identity,owner,ok),'fictional-'+kind)
    }
    assert(controller.snapshot(ok).simulationComplete)
    assert(first.deliver().duplicate)
    assert.equal(controller.snapshot(ok).attempts.length,2)
    prepare(2)
    assert(!controller.snapshot(ok).simulationComplete)
    assert(!controller.snapshot(ok).portal)
  })

  it('holds both jobs if a receipt is claimed by another decision in the same exercise',async()=>{
    const keys = new FictionalProofKeys()
    const first = setup(scope,keys)
    const other = setup({...scope,tenantId:'other',jobId:'other-job'},keys)
    const a = first.prepare(1).deliver().identity
    const b = other.prepare(1).deliver().identity
    await first.controller.review(a)
    await other.controller.review(b)
    const decision = first.controller.decide('written',a,owner,ok)
    first.controller.reconcile(decision,'fictional-shared')
    first.controller.reconcile(first.controller.decide('portal',a,owner,ok),'fictional-portal')
    assert(first.controller.snapshot(ok).simulationComplete)
    const next = other.controller.decide('written',b,owner,ok)
    assert.throws(()=>other.controller.reconcile(next,'fictional-shared'))
    for (const {controller} of [first,other]) {
      assert(controller.snapshot(ok).receiptConflict)
      assert(!controller.snapshot(ok).simulationComplete)
    }
  })

  it('holds unsupported products even when their job, bundle and reference agree',()=>{
    const {originals} = setup()
    for (const productId of ['yellow-letter','postcard_5x7','unverified']) {
      const other = {...scope,productId}
      const bundle = new FictionalProofBundle(other,slots)
      assert.throws(()=>new FictionalBundleReview(bundle,other,owner,originals),/manual review/)
    }
  })

  it('rejects changed baselines, missing reference slots and reusing a single receipt for both decisions',async()=>{
    const {controller,originals,prepare} = setup()
    for (const field of ['originalSha256','expectedSha256','approvedCsv']) {
      const bundle = new FictionalProofBundle(scope,slots)
      assert.throws(()=>new FictionalBundleReview(bundle,scope,owner,[{...originals[0],[field]:'changed'}]))
    }
    const incomplete = new FictionalProofBundle(scope,slots)
    const mismatch = new FictionalBundleReview(incomplete,scope,owner,originals.slice(1))
    const one = prepare(1).deliver().identity
    const ref = {...scope,revision:1}
    const files = slots.map(slot=>({slot,name:slot+'.pdf',bytes:fixture('correct')}))
    incomplete.register(ref,'fictional-missing',files.map(f=>({slot:f.slot,sha256:hash(f.bytes)})))
    const identity = incomplete.receive(fictionalProofSource,ref,'fictional-missing',files).identity
    assert.equal((await mismatch.review(identity)).state,'manual-review')
    assert.throws(()=>mismatch.decide('written',identity,owner,ok))
    await controller.review(one)
    controller.reconcile(controller.decide('written',one,owner,ok),'fictional-same')
    const portal = controller.decide('portal',one,owner,ok)
    assert.throws(()=>controller.reconcile(portal,'fictional-same'))
    assert(!controller.snapshot(ok).simulationComplete)
    assert(controller.snapshot(ok).receiptConflict)
  })
})
