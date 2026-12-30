// Local browser exercise only. Write a fresh set under an ignored temporary folder.
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
const require = createRequire(import.meta.url)
require('../setup/register.js')
const {readPostageBatch}=require('../../lib/reconciliation/postage-source')
const {fictionalPdf,fictionalRows}=require('./postage-pdf.fixture')
const root=join(process.cwd(),'.cache','postage-extraction')
await mkdir(root,{recursive:true})
const dir=await mkdtemp(join(root,'sample-'))
const sample=readPostageBatch()
for(const [n,d] of sample.documents.entries()) {
  const pdf=await fictionalPdf(d,d.id==='SIM-S102'?{splitAt:10}:{})
  await writeFile(join(dir,(n+1)+'-'+d.id+'.pdf'),pdf)
}
const invoice=sample.documents.find(d=>d.kind==='invoice')
const rows=fictionalRows(invoice)
rows.push(['Postage','$999.00'])
await writeFile(join(dir,'unclear.pdf'),await fictionalPdf(invoice,{rows}))
console.log(dir)
