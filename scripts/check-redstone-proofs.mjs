// Run with Node 22.13+ from the project root. All PDFs and recipient data are fictional.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { decodeProofPages } from './redstone-proof-pages.mjs'

const require = createRequire(import.meta.url)
require('../tests/setup/register.js')

// Two opaque one-pixel PNGs. Replacing one changes only the painted image, never its dimensions.
const green = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGMQsDcDAADoAIazaxdMAAAAAElFTkSuQmCC'
const red = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNYqmMGAAKBAQhCGWDlAAAAAElFTkSuQmCC'

function sheet(pdf, variant) {
  const page = pdf.addPage([504, 360])
  page.setTrimBox(36, 36, variant === 'trim' ? 420 : 432, 288)
  page.setBleedBox(27, 27, 450, 306)
  for (const x of [36, 468]) {
    for (const y of [36, 324]) {
      const dx = x === 36 ? -1 : 1
      const dy = y === 36 ? -1 : 1
      page.drawLine({ start: { x: x + dx * 9, y }, end: { x: x + dx * 23.17, y }, thickness: 0.5 })
      page.drawLine({ start: { x, y: y + dy * 9 }, end: { x, y: y + dy * 23.17 }, thickness: 0.5 })
    }
  }
  return page
}

async function fixture(variant) {
  const pdf = await PDFDocument.create({ updateMetadata: false })
  const regular = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const logo = await pdf.embedPng(variant === 'image' ? red : green)
  const front = sheet(pdf, variant)
  front.drawImage(logo, { x: 72, y: 90, width: 64, height: 64 })
  front.drawText(variant === 'text' ? 'Summer seed swap' : 'Spring seed swap', {
    x: variant === 'shift' ? 106 : 72, y: 230, size: 28,
    font: variant === 'font' ? regular : bold,
    color: variant === 'color' ? rgb(0.9, 0.1, 0.3) : rgb(0.1, 0.3, 0.2),
  })
  if (variant === 'missing') return pdf.save()
  const back = sheet(pdf, variant)
  back.drawText('Juniper Test Club\n100 Example Way\nBoston, MA 02108', {
    font: regular, x: 60, y: 292, size: 10, lineHeight: 13,
  })
  if (variant !== 'original') {
    if (variant !== 'missing postage') back.drawText('POSTAGE', { font: bold, x: 399, y: 276, size: 8 })
    const address = [
      variant === 'recipient' ? 'Jordan Example' : 'Morgan Example',
      '200 Test Avenue Unit 8',
      variant === 'ZIP' ? 'Boston MA 02108-0006' : 'Boston MA 02108-0005',
    ]
    for (const [i, line] of address.entries()) {
      const x = variant === 'misplaced street' && i === 1 ? 160 : 208
      back.drawText(line, { font: regular, x, y: 143 - 14 * i, size: 11 })
    }
    // Simulated ink only. These bars encode no postal data.
    for (let i = 0; i < 60 && variant !== 'missing barcode'; i++) {
      if (variant === 'changed barcode' && i === 20) continue
      back.drawRectangle({ x: 208 + i * 3, y: 70, width: 1.4, height: i % 3 === 0 ? 6 : 10 })
    }
  }
  return pdf.save()
}

async function checkDecoder(bytes) {
  const copy = Uint8Array.from(bytes)
  const [front, back] = await decodeProofPages(bytes)
  assert.deepEqual(bytes, copy)
  for (const page of [front, back]) {
    assert.deepEqual([page.width, page.height], [1008, 720])
    assert.ok(page.pixels instanceof Uint8Array)
    assert.equal(page.pixels.length, page.width * page.height * 4)
  }
  assert.equal(front.images, 1)
  assert.equal(back.images, 0)
  const title = front.text.find(item => item.value === 'Spring seed swap')
  assert.equal(title?.font, 'Helvetica-Bold')
  assert.deepEqual([title.x, title.y, title.height], [72, 230, 28])
  assert.ok(title.width > 0)
  assert.ok(back.text.some(item => item.value === 'POSTAGE'))
  assert.ok(back.text.some(item => item.value.includes('02108-0005')))
  const sample = ((360 - 120) * 2 * front.width + 100 * 2) * 4
  assert.deepEqual([...front.pixels.slice(sample, sample + 4)], [16, 63, 54, 255])

  await assert.rejects(decodeProofPages(new Uint8Array(10 * 1024 * 1024 + 1)), /10 MiB/)
  await assert.rejects(decodeProofPages(bytes.slice(0, -20)), /Invalid PDF/)
  const corrupt = Buffer.from(bytes)
  const xref = corrupt.lastIndexOf('startxref')
  assert.ok(xref > 0)
  corrupt.write('bad-table', xref)
  await assert.rejects(decodeProofPages(corrupt), /Invalid PDF/)
  const giant = await PDFDocument.create({ updateMetadata: false })
  giant.addPage([10_000, 10_000])
  await assert.rejects(decodeProofPages(await giant.save()), /dimensions/)

  const repeated = await PDFDocument.create({ updateMetadata: false })
  const page = sheet(repeated)
  const stamp = await repeated.embedPng(green)
  for (const x of [70, 100]) page.drawImage(stamp, { x, y: 90, width: 20, height: 20 })
  const [painted] = await decodeProofPages(await repeated.save())
  assert.equal(painted.images, 2)
  sheet(repeated)
  sheet(repeated)
  await assert.rejects(decodeProofPages(await repeated.save()), /one or two/)
}

async function checkCorrection(original, compare, csv) {
  const { ProofReviewSimulation, SimulatedProofRequests } = require('../lib/fulfillment/proof-review-simulation')
  const hash = bytes => createHash('sha256').update(bytes).digest('hex')
  const approvedBytes = original.slice()
  const identity = {
    ownerId: 'demo-owner', orderId: 'demo-order', jobId: 'demo-job', productId: 'demo-4x6',
    listRevision: hash(csv), approvalRevision: 'approval-1', originalSha256: hash(original),
  }
  const approval = { ...identity, approvedAt: '2026-12-16T00:00:00Z', reviewerId: 'fictional-reviewer' }
  const registry = new SimulatedProofRequests()
  const run = new ProofReviewSimulation(approval, original, compare, registry)
  const receive = async (revision, bytes) => {
    const proof = { ...identity, revision, proofSha256: hash(bytes) }
    const key = 'demo-request-' + revision
    registry.register(key, proof)
    return run.receive(proof, bytes, key)
  }
  const eligible = latest => ({
    latest, customerApprovalValid: true, paymentCaptured: true,
    productionEligible: true, cancelled: false, productionHold: false,
  })

  const wrong = await receive(1, await fixture('ZIP'))
  assert.equal(wrong.disposition, 'needs-corrections')
  assert.equal(wrong.comparison.grade, 'D')
  assert.match(wrong.draft.body, /02108-0005.*02108-0006/)
  assert.throws(() => run.simulateApproval(eligible(wrong.proof)))
  const correction = run.simulateOwnerApprovedCorrection(
    approval.reviewerId, wrong.proof, wrong.draft.sha256, 'Incorrect ZIP+4 in the fictional mailing address.',
  )
  assert.equal(run.state, 'awaiting-receipt')
  run.confirmSimulatedReceipt(wrong.proof, correction.communicationId, 'correction-receipt')
  assert.equal(run.state, 'pre-print')

  const clean = await receive(2, await fixture('merged'))
  assert.equal(clean.comparison.grade, 'A')
  assert.equal(clean.disposition, 'check-eligibility')
  assert.deepEqual(clean.resolved, wrong.comparison.issues)
  assert.deepEqual(clean.remaining, [])
  assert.deepEqual(clean.introduced, [])
  assert.throws(() => run.simulateApproval(eligible(wrong.proof)))
  const decision = run.simulateApproval(eligible(clean.proof))
  run.confirmSimulatedReceipt(clean.proof, decision.communicationId, 'approval-receipt')
  assert.throws(() => run.simulateApproval(eligible(clean.proof)))
  const result = run.snapshot()
  assert.equal(result.state, 'simulated-approval-recorded')
  assert.deepEqual(result.communications.map(item => [item.kind, item.proof.revision]),
    [['would-request-correction', 1], ['would-approve', 2]])
  assert.deepEqual(result.originalPdf, approvedBytes)
  assert.deepEqual(original, approvedBytes)
}

async function main() {
  const original = await fixture('original')
  const expected = await fixture('merged')
  await checkDecoder(expected)
  console.log('Offline PDF rendering and input limits passed.')
  const { compareProofs } = require('../lib/fulfillment/proof-comparison')
  const { buildRedstoneCsv } = require('../lib/fulfillment/redstone-core')
  const approvedCsv = buildRedstoneCsv([{ first_name:'Morgan', last_name:'Example', address_line_1:'200 Test Avenue',
    address_line_2:'Unit 8', city:'Boston', state:'MA', zip_code:'02108-0005' }])
  const options = { decode: decodeProofPages, expectedMergedPdf: expected, approvedCsv }
  const exact = await compareProofs(original, await fixture('merged'), options)
  assert.equal(exact.grade, 'A', JSON.stringify(exact.issues))
  const missingReference = await compareProofs(original, expected, { decode: decodeProofPages })
  assert.equal(missingReference.grade, 'E')
  const alterations = [
    'text', 'missing', 'trim', 'shift', 'color', 'font', 'image',
    'missing barcode', 'changed barcode', 'missing postage', 'misplaced street', 'ZIP', 'recipient',
  ]
  for (const variant of alterations) {
    const result = await compareProofs(original, await fixture(variant), options)
    assert.equal(result.grade, 'D', variant + ': ' + JSON.stringify(result.issues))
    assert.ok(result.issues.some(issue => issue.severity === 'D'), variant)
  }
  // The structural reader accepts trailing comments. The stricter raster decoder must refuse them.
  const damaged = Buffer.concat([expected, Buffer.from('\n% incomplete update')])
  let decodes = 0
  const failed = await compareProofs(original, damaged, {
    ...options, decode(bytes) { decodes++; return decodeProofPages(bytes) },
  })
  assert.equal(decodes, 3)
  assert.equal(failed.grade, 'E')
  assert.ok(failed.issues.some(issue => issue.severity === 'E' && issue.location === 'Verification'))
  console.log('Proof comparison passed the matching file, missing reference, failed decoder and ' +
    alterations.length + ' altered files.')
  await checkCorrection(original, (source, proof) => compareProofs(source, proof, options), approvedCsv)
}

const fetch = globalThis.fetch
let requests = 0
globalThis.fetch = async () => {
  requests++
  throw new Error('Unexpected network request in the offline proof test.')
}
try {
  await main()
  assert.equal(requests, 0)
  console.log('ZIP correction and approval simulation passed. Original preserved. Zero fetch calls.')
} finally {
  globalThis.fetch = fetch
}
