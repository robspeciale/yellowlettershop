import { strict as assert } from 'node:assert'
import { PDFDocument } from 'pdf-lib'
import { compareProofs, type ProofPage } from '@/lib/fulfillment/proof-comparison'

const run = (value:string,x:number,y:number) => ({ value,x,y,width:32,height:9,font:'Helvetica' })
function pixel(page:ProofPage,x:number,y:number,value:number) {
  page.pixels[((720-2*y)*1008+x*2)*4]=value
}
function fixture(merged:boolean) {
  const page = (value:string):ProofPage => ({ width:1008,height:720,images:0,
    text:[run(value,64,280)],pixels:new Uint8Array(1008*720*4).fill(255) })
  const front=page('Call 202-555-0100. Offer $25 at example.test')
  const back=page('Return address')
  if (merged) {
    back.text.push(run('POSTAGE',400,275),run('Robin Example',205,144),run('1 Test St',205,124),run('Boston MA 02108',205,104))
    for (const [x,y] of [[400,275],[205,144],[205,75]]) pixel(back,x,y,0)
  }
  return [front,back]
}

describe('Fictional 4 x 6 proof comparison', () => {
  let pdf:Uint8Array
  before(async () => {
    const doc=await PDFDocument.create()
    for (let n=0;n<2;n++) {
      const p=doc.addPage([504,360])
      p.setTrimBox(36,36,432,288)
      p.setBleedBox(27,27,450,306)
    }
    pdf=await doc.save()
  })

  const list='First,Last,address,address2,City,State,zip,Company\nRobin,Example,1 Test St,,Boston,MA,02108,\n'
  const check = (change:(side:ProofPage[])=>void, rules={}, invalidReference=false, approvedCsv=list) => {
    let index=0
    return compareProofs(pdf,pdf,{ approvedCsv,expectedMergedPdf:pdf,tolerances:rules,decode:async () => {
      const pages=fixture(index > 0)
      if (index++ === (invalidReference ? 1 : 2)) change(pages)
      return pages
    } })
  }

  it('separates exact, tiny outside specks and excessive noise with bounded rules',async () => {
    assert.equal((await check(()=>{})).grade,'A')
    const speck = ([front]:ProofPage[]) => pixel(front,10,10,254)
    const minor=await check(speck)
    assert.equal(minor.issues[0].location,'Pixels (10.25, 9.75 pt) to (10.25, 9.75 pt)')
    const excess=await check(speck,{ maxSpecks:0 })
    assert.equal(minor.grade,'B')
    assert.equal(excess.grade,'C')
    assert.notEqual(minor.ruleVersion,excess.ruleVersion)
    assert.equal((await check(speck,{ maxSpecks:1e6 })).grade,'E')
    assert.equal((await check(([front]) => pixel(front,64,280,254))).grade,'D')
  })

  it('never discounts critical text even when every pixel matches',async () => {
    for (const [page,index] of [[0,0],[1,0],[1,1],[1,2],[1,3],[1,4]]) {
      const report=await check(pages => { pages[page].text[index].value+='!' })
      assert.equal(report.grade,'D')
      assert.equal(report.issues[0].page,page+1)
      assert.notEqual(report.issues[0].expected,report.issues[0].actual)
    }
  })

  it('shares both noise limits across the whole proof', async()=>{
    for (const [perSide,grade] of [[2,'B'],[4,'C'],[16,'C'],[17,'D']] as const) {
      const result=await check(pages=>{
        for (const page of pages) for (let i=0;i<perSide;i++) pixel(page,5+i,10,254)
      })
      assert.equal(result.grade,grade)
      assert.deepEqual(result.issues.map(issue=>issue.severity),[grade,grade])
    }
  })

  it('requires exact barcode, placement and font evidence',async () => {
    assert.equal((await check(([,back])=>pixel(back,205,75,1))).grade,'D')
    assert.equal((await check(([,back])=>{ back.text[2].x+=0.01 })).grade,'D')
    assert.equal((await check(([front])=>{ front.text[0].font='Substitute' })).grade,'D')
  })

  it('holds altered or incomplete reference overlays and renders needing OCR',async () => {
    assert.equal((await check(([front])=>pixel(front,34,20,0),{},true)).grade,'E')
    assert.equal((await check(([,back])=>pixel(back,205,75,255),{},true)).grade,'E')
    assert.equal((await check(([,back])=>{ back.text[2].x=12 },{},true)).grade,'E')
    assert.equal((await check(([front])=>{ front.text=[] })).grade,'E')
    assert.equal((await check(pages=>{ pages.pop() })).grade,'E')
    const failure = await compareProofs(pdf,pdf,{ approvedCsv:list,expectedMergedPdf:pdf,decode:async () => { throw Error('private') } })
    assert.equal(failure.grade,'E')
    assert.doesNotMatch(JSON.stringify(failure),/private/)
  })

  it('requires the independent mailing list even if the expected merge and proof agree',async()=>{
    for (const csv of ['',list.replace('Robin','Bob'),list.replace('02108','02109'),list + list.split('\n')[1]+'\n']) {
      assert.equal((await check(()=>{}, {},false,csv)).grade,'E')
    }
  })
})
