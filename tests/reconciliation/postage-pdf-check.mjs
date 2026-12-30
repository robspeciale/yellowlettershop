// Run independently on Node 22.13+ to exercise the same PDF.js version as the browser.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { OPS, getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
const require = createRequire(import.meta.url)
require('../setup/register.js')
const {fictionalPdf,fictionalRows}=require('./postage-pdf.fixture')
const {readPostageBatch}=require('../../lib/reconciliation/postage-source')
const {readPostagePdfs}=require('../../lib/reconciliation/postage-pdf')
const {reconcilePostage}=require('../../lib/reconciliation/postage-match')

const reader={open:data=>getDocument({data,verbosity:0,useSystemFonts:true,stopAtErrors:true}),ops:OPS}
const sample=readPostageBatch()
const files=await Promise.all(sample.documents.map(async doc=>new File([
  await fictionalPdf(doc,doc.id==='SIM-S102'?{splitAt:10}:{})
],'resend.pdf')))
const read=(input,signal=new AbortController().signal)=>readPostagePdfs(input,reader,signal)
const valid=await read(files)
assert.deepEqual(valid.issues,[])
assert.deepEqual(valid.documents,sample.documents)
const report=reconcilePostage({...sample,documents:valid.documents})
assert.deepEqual([report.matched,report.cents,report.replays],[2,79412,1])
assert.deepEqual(report.rows.map(x=>x.status),['matched','matched','review','waiting','review'])

const invoice=sample.documents.find(d=>d.kind==='invoice')
const rows=fictionalRows(invoice)
const bad=[
  {blank:true},{overlay:true},{wrongPage:true},{splitAt:9,omitLast:true},
  {rows:rows.filter(([k])=>k!=='Postage credit')},
  {rows:[...rows,['Postage','$900.00']]},
  {rows:rows.map(([k,v])=>[k,k==='Postage'?'$51O.60':v])},
  {rows:rows.map(([k,v])=>[k,k==='Invoice total'?'$999.99':v])},
]
const broken=await Promise.all(bad.map(async options=>new File([await fictionalPdf(invoice,options)],'private.pdf')))
broken.push(new File([await files[0].slice(0,-48).arrayBuffer()],'truncated.pdf'))
broken.push(new File(['not a PDF'],'wrong.pdf'))
broken.push(new File(['[]'],'invoices.json'))
const held=await read([files[0],...broken])
assert.equal(held.parsed,1)
assert.deepEqual(held.issues.map(i=>i.position),broken.map((_,i)=>i+2))
assert.deepEqual(held.documents,[])
assert(!JSON.stringify(held).match(/private\.pdf|SIM-|51O/))
const updated={...invoice,postageCents:invoice.postageCents+1}
const conflict=await read([...files,new File([await fictionalPdf(updated)],'resend.pdf')])
assert.equal(conflict.issues.length,0)
const reviewed=reconcilePostage({...sample,documents:conflict.documents})
assert.equal(reviewed.rows[0].status,'review')
assert.equal(reviewed.cents,27552)
console.log('16 PDF records verified, 11 unclear files held, changed same-name content disputed')
