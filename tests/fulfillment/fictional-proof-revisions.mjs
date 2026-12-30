// Run with Node 22.13+. Generate all artwork, records and revision PDFs in memory.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { createCanvas } from '@napi-rs/canvas'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import QRCode from 'qrcode'
import { decodeProofPages } from '../../scripts/redstone-proof-pages.mjs'

const require = createRequire(import.meta.url)
require('../setup/register.js')
const { pinProofComparison } = require('../../lib/fulfillment/proof-revision-comparison')
const { FictionalProofBundle, fictionalProofSource } = require('../../lib/fulfillment/proof-bundle')
const { FictionalBundleReview } = require('../../lib/fulfillment/proof-bundle-review')
const { buildRedstoneCsv } = require('../../lib/fulfillment/redstone-core')
const hash = bytes => createHash('sha256').update(bytes).digest('hex')

const pixelRegions = [
  { page:1, name:'Line spacing', x:60, y:205, width:270, height:75 },
  { page:1, name:'Disclosure color', x:60, y:58, width:305, height:26 },
  { page:1, name:'QR code', x:350, y:180, width:100, height:100 },
  { page:1, name:'Photo', x:60, y:90, width:180, height:108 },
  { page:2, name:'Postage', x:392, y:245, width:59, height:62 },
  { page:2, name:'Recipient', x:180, y:95, width:288, height:85 },
  { page:2, name:'Mailing barcode', x:180, y:36, width:288, height:59 },
]

function sheet(pdf) {
  const page = pdf.addPage([504,360])
  page.setTrimBox(36,36,432,288)
  page.setBleedBox(27,27,450,306)
  for (const x of [36,468]) for (const y of [36,324]) {
    const dx = x===36 ? -1 : 1
    const dy = y===36 ? -1 : 1
    page.drawLine({start:{x:x+9*dx,y},end:{x:x+23*dx,y},thickness:0.5})
    page.drawLine({start:{x,y:y+9*dy},end:{x,y:y+23*dy},thickness:0.5})
  }
  return page
}

// Same-size synthetic landscape JPEGs exercise image replacement without a change in image count.
function landscape(replaced) {
  const canvas = createCanvas(320,180)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#1f6099'
  ctx.fillRect(0,0,320,180)
  ctx.fillStyle = '#ffdf79'
  ctx.beginPath()
  ctx.arc(replaced ? 255 : 75,46,23,0,2*Math.PI)
  ctx.fill()
  ctx.fillStyle = '#184d46'
  for (let x=0; x<320; x++) ctx.fillRect(x,108+24*Math.cos(x/40),1,180)
  return canvas.toBuffer('image/jpeg',90)
}

async function renderPdf(change = {}, merge = true) {
  const pdf = await PDFDocument.create({updateMetadata:false})
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  const front = sheet(pdf)
  front.drawText('Mock photo exhibition\nFictional event only', {
    x:72, y:256, font, size:16, lineHeight:22+(change.spacing ?? 0),
  })
  front.drawText('Sample artwork. For local review only.', {
    x:72, y:66, font, size:11, color:change.color ? rgb(1,0,0) : rgb(0,0,0),
  })
  const qr = await pdf.embedPng(await QRCode.toBuffer('FICTIONAL-PROOF-ONLY'))
  front.drawImage(qr, {x:360+(change.qr ?? 0), y:195, width:72, height:72})
  const photo = await pdf.embedJpg(landscape(change.photo))
  front.drawImage(photo, {x:72, y:100, width:160, height:90})
  if (change.extra) front.drawRectangle({x:402, y:110, width:1, height:1})

  const back = sheet(pdf)
  back.drawText('Fictional Exhibition\n42 Sample Place\nBoston MA 02108', {x:58,y:285,size:11,font,lineHeight:14})
  if (merge) {
    back.drawText('POSTAGE', {x:400, y:274+(change.postage ?? 0), font, size:8})
    const lines = ['Bay Example','25 Test Lane Unit 8']
    if (!change.missing) lines.push('Boston MA 02108-0005')
    lines.forEach((line,i)=>back.drawText(line, {x:210, y:145-17*i, size:12, font}))
    // Simulated marks only. These bars encode no postal data.
    for (let i=0; i<60; i++) {
      back.drawRectangle({x:210+3*i, y:70+(change.barcode ?? 0), width:1.4, height:i%3===0 ? 6 : 10})
    }
  }
  return pdf.save()
}

function names(issues) {
  return issues.filter(i=>i.location.startsWith('Pixels ')).map(i=>i.expected.replace(/^Unchanged /,''))
}

async function exercise() {
  const approvedCsv = buildRedstoneCsv([{first_name:'Bay', last_name:'Example', address_line_1:'25 Test Lane',
    address_line_2:'Unit 8', city:'Boston', state:'MA', zip_code:'02108-0005'}])
  const original = await renderPdf({}, false)
  const expectedMergedPdf = await renderPdf()
  const options = {decode:decodeProofPages, approvedCsv, expectedMergedPdf, pixelRegions}
  const scope = { tenantId:'team', ownerId:'owner', orderId:'order', jobId:'job',
    productId:'postcard_4x6', listRevision:hash(approvedCsv), approvalRevision:'original' }
  const slot = 'card'
  const reviewer = 'fictional-owner'
  const bundle = new FictionalProofBundle(scope,[slot])
  const review = new FictionalBundleReview(bundle,scope,reviewer,[{
    ...options, original, slot, originalSha256:hash(original), expectedSha256:hash(expectedMergedPdf),
  }])
  const checks = {customerApprovalValid:true,captureConfirmed:true,orderReceiptVerified:true,
    heldAtPrinter:true,listCurrent:true,productionEligible:true,cancelled:false,refunded:false,
    disputed:false,excluded:false,approvalsStopped:false}
  const history = []
  const revision = async change => {
    const bytes = await renderPdf(change)
    const ref = {...scope,revision:history.length+1}
    const key = 'fictional-revision-'+ref.revision
    const name = ['TA.pdf','TA.pdf','YB.pdf','MG.pdf'][history.length]
    const identity = bundle.register(ref,key,[{slot,sha256:hash(bytes)}])
    bundle.receive(fictionalProofSource,ref,key,[{slot,name,bytes}],'Proofs.zip')
    const result = await review.review(identity)
    const [{report,changes}] = result.files
    assert.equal(report.originalSha256, hash(original))
    assert.equal(report.listRevision, hash(approvedCsv))
    assert.equal(report.proofSha256, hash(bytes))
    assert.equal(report.grade, Object.keys(change).length ? 'D' : 'A', JSON.stringify(report.issues))
    if (report.grade==='D') assert.throws(()=>review.decide('written',identity,reviewer,checks))
    history.push(report.issues)
    return changes
  }

  const first = await revision({spacing:3, color:true, qr:4, postage:3, barcode:4, missing:true})
  assert.deepEqual(names(first.introduced),
    ['Line spacing','Disclosure color','QR code','Postage','Recipient','Mailing barcode'])
  assert.ok(first.introduced.some(i=>i.expected==='Boston MA 02108-0005' && i.actual==='(absent)'))
  assert.ok(first.introduced.some(i=>i.location.startsWith('Placement ') && i.page===1))

  const second = await revision({spacing:-1, barcode:2, photo:true})
  assert.deepEqual(names(second.resolved), ['Disclosure color','QR code','Postage','Recipient'])
  assert.deepEqual(names(second.remaining), ['Line spacing','Mailing barcode'])
  assert.deepEqual(names(second.introduced), ['Photo'])
  assert.ok(!second.introduced.some(i=>i.location==='Image count'))

  const third = await revision({photo:true, qr:-3, extra:true})
  assert.deepEqual(names(third.resolved), ['Line spacing','Mailing barcode'])
  assert.deepEqual(names(third.remaining), ['Photo'])
  assert.deepEqual(names(third.reintroduced), ['QR code'])
  assert.deepEqual(names(third.introduced), ['Unchanged']) // Outside every approved region.
  const fourth = await revision({})
  assert.deepEqual(fourth.resolved, history[2])
  assert.deepEqual(history[3], [])
  const current = bundle.latest()
  assert.equal(review.snapshot(checks).reviews.length,4)
  const written = review.decide('written',current,reviewer,checks)
  assert.throws(()=>review.decide('portal',current,reviewer,checks))
  review.reconcile(written,'fictional-written')
  assert.equal(review.snapshot(checks).simulationComplete,false)
  review.reconcile(review.decide('portal',current,reviewer,checks),'fictional-portal')
  assert.equal(review.snapshot(checks).simulationComplete,true)
  assert.equal(review.snapshot(checks).productionReleased,false)

  // Even a perfect pixel match against a contaminated reference must fail.
  for (const change of [{photo:true},{missing:true}]) {
    const contaminated = await renderPdf(change)
    const invalid = pinProofComparison(original, {...options, expectedMergedPdf:contaminated})
    assert.equal((await invalid(original, contaminated)).grade, 'E')
  }
}

const fetch = globalThis.fetch
let requests = 0
globalThis.fetch = async () => {
  requests++
  throw Error('Unexpected network request during offline proof comparison')
}
try {
  await exercise()
  assert.equal(requests, 0)
  console.log('Four rendered revisions and two contaminated references passed. Zero fetch calls.')
} finally {
  globalThis.fetch = fetch
}
