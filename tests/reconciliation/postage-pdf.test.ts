import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import { readPostageBatch } from '@/lib/reconciliation/postage-source'
import { parsePostageFields } from '@/lib/reconciliation/postage-pdf-fields'
import { readPostagePdfs, type TrainingReader } from '@/lib/reconciliation/postage-pdf'
import { fictionalRows } from './postage-pdf.fixture'

const sample=readPostageBatch()
const titles={invoice:'Redstone invoice',statement:'Redstone mailing statement',receipt:'USPS mailing transaction receipt'}

describe('Fictional PDF postage fields',()=>{
  it('reconstructs all printed evidence and validates totals independently of field ordering',()=>{
    for(const document of sample.documents) {
      const rows=fictionalRows(document)
      const parse=(input:[string,string][])=>parsePostageFields(titles[document.kind],document.id,input)
      assert.deepEqual(parse([...rows].reverse()),document)
      assert.throws(()=>parse([...rows,rows[0]]),/Repeated/)
      assert.throws(()=>parse([...rows,['Other document','unknown']]),/Unrecognized/)
      assert.throws(()=>parse(rows.slice(1)),/Workspace/)
      assert.throws(()=>parse([...rows.slice(0,-1),[rows[rows.length-1][0],'$999.99']]))
      assert.throws(()=>parse(rows.map(([key,value])=>[key,key==='Job number'?'wrong tenant':value])))
    }
  })

  it('requires explicit service, credit, valid grouping and exact cents',()=>{
    const inv=sample.documents.find(d=>d.kind==='invoice')!
    for(const [field,value] of [['Postage','$518.6'],['Postage','$51O.60'],['Postage credit',''],
      ['Postage credit','-$0.00'],['Postage','$5,18.60'],['Pieces','80O'],['Mail class','Discount'],
      ['Workspace','other'],['Mailing date','2027-02-29'],['Product','letter']]) {
      const rows=fictionalRows(inv).map(([k,v]):[string,string]=>[k,field===k?value:v])
      assert.throws(()=>parsePostageFields(titles.invoice,inv.id,rows))
    }
    const st=sample.documents.find(d=>d.kind==='statement')!
    const rows=fictionalRows(st)
    for (const [label,value] of [['Rate band 1','500 at $0.621'],['Rate band 1','500 at $0.621x'],
      ['Rate band 1','499 at $0.6210'],['Full-Service pieces','801'],['Preparation','Unknown']]) {
      assert.throws(()=>parsePostageFields(titles.statement,st.id,rows.map(([k,v])=>[k,label===k?value:v])))
    }
  })

  it('holds size limits, mixed formats and private errors without passing any partial evidence',async()=>{
    const reader:TrainingReader={open(){throw Error('must not open')},get ops():never{throw Error('must not parse')}}
    const file=(size:number,name='test.pdf')=>({size,name,arrayBuffer:async()=>{throw Error('private failure')}} as unknown as File)
    for(const selection of [[],Array(25).fill(file(1)),Array(9).fill(file(1024*1024)),
      [file(1024*1024+1)],[file(1,'extra.json')],[file(1)]]) {
      const result=await readPostagePdfs(selection,reader,new AbortController().signal)
      assert.equal(result.issues.length,1)
      assert(!JSON.stringify(result).includes('private failure'))
      assert.deepEqual(result.documents,[])
    }
  })

  it('aborts on access loss before opening another document',async()=>{
    const controller=new AbortController()
    const file={size:10,name:'sim.pdf',arrayBuffer:async()=>{controller.abort();return new ArrayBuffer(10)}} as File
    await assert.rejects(readPostagePdfs([file,file],{} as TrainingReader,controller.signal),/abort/i)
  })
})
