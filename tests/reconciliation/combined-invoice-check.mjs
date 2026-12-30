// Run on Node 22.13+ to exercise real PDF.js reads in memory using fictional evidence only.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { OPS, getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
const require=createRequire(import.meta.url)
require('../setup/register.js')
const {fictionalPdf}=require('./postage-pdf.fixture')
const {readPostagePdfs}=require('../../lib/reconciliation/postage-pdf')
const {supplierPacket,reviewer}=require('./combined-invoice.fixture')
const {reviewCombined}=require('./combined-invoice')

const reader={open:data=>getDocument({data,verbosity:0,useSystemFonts:true,stopAtErrors:true}),ops:OPS}
const packet=supplierPacket()
const file=async doc=>new File([await fictionalPdf(doc)],'training.pdf',{type:'application/pdf'})
const files=await Promise.all(packet.documents.map(file))
async function read(selected) {
  const parsed=await readPostagePdfs(selected,reader,new AbortController().signal)
  assert.deepEqual(parsed.issues,[])
  return reviewCombined(reviewer,{...packet,documents:parsed.documents})
}
const report=await read(files)
assert.equal(report.status,'matched')
assert.deepEqual([report.netCents,report.creditCents,report.contributionCents],[51284,127,8216])
assert.deepEqual(await read([...files,...files].reverse()),{...report,repeatedDocuments:3})
const changed=await file({...packet.documents[0],otherCents:609})
assert.equal((await read([...files,changed])).status,'review')
assert.equal((await read(files.slice(0,2))).status,'review')
console.table(report.rows)
console.log('Fictional PDFs matched, replays counted once, conflicting invoice and absent receipt held.')
