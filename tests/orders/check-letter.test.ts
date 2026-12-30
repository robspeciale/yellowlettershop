import { strict as assert } from 'node:assert'
import { PDFDocument } from 'pdf-lib'
import { checkLetterArt } from './check-letter-art'
import { checkLetterOrder, checkWindow, fields, mockWindow, variants, type WindowRun } from './check-letter'

describe('P0.9 separate fictional Check Letter', function () {
  it('uses Yellow Letter retail pricing and never chooses a fold, window spec or release', () => {
    const sample = checkLetterOrder()
    assert.equal(sample.retailBasis, 'Yellow Letter')
    assert.equal(sample.retailCents, null)
    for (const cents of [101, 249, 42561]) assert.equal(checkLetterOrder(cents).retailCents, cents)
    for (const invalid of [NaN, -1, 1.5, Infinity]) assert.throws(() => checkLetterOrder(invalid))
    assert.deepEqual(sample.sheet, { widthIn:8.5, heightIn:11, perforation:'bottom' })
    assert.deepEqual(sample.envelope, { size:'#10', windowed:true, supplierTemplate:null })
    assert.deepEqual(sample.fold, { owner:'Redstone', instructions:null })
    assert.equal(sample.productionApproved, false)
    assert.equal(sample.releasable, false)
  })

  it('builds one intact portrait sheet for each explicitly fictional example', async () => {
    for (const variant of variants) {
      const pdf = await PDFDocument.load(await checkLetterArt(variant))
      assert.equal(pdf.getPageCount(), 1)
      assert.deepEqual(pdf.getPage(0).getSize(), { width:612, height:792 })
      assert.equal(pdf.getForm().getFields().length, 0)
    }
  })

  const runs:WindowRun[] = fields.map(({value,x,y,size}) => ({ value,x,y,width:132,height:size }))
  it('requires the exact pay line, fictional recipient and complete street and locality', () => {
    assert.deepEqual(fields.map(item => item.value), [
      'Pay to the order of', 'Avery Example', '123 Fictional Lane', 'Testville, ZZ 00000',
    ])
    assert.equal(checkWindow(runs, () => true).passed, true)
    for (const [i, line] of runs.entries()) {
      const without = runs.filter((_, index) => i !== index)
      for (const alternative of [
        without, [...runs, line], [...without, { ...line,value:line.value.slice(0,-1) }],
        [...without,{ ...line,x:line.x+18 }], [...without,{ ...line,y:line.y+1 }],
        [...without,{ ...line,width:mockWindow.width }], [...without,{ ...line,height:NaN }],
      ]) assert.equal(checkWindow(alternative, () => true).passed, false)
      const masked = checkWindow(runs, index => index !== i)
      assert.equal(masked.passed, false)
      assert.equal(masked.lines[i].issue, 'Obscured or changed')
    }
  })

  it('holds missing image evidence and extra text even when the four extracted values match', () => {
    assert.equal(checkWindow(runs, () => false).passed, false)
    assert.equal(checkWindow([...runs,{ ...runs[0],value:'Unexpected' }], () => true).passed, false)
    assert.equal(checkWindow([], () => true).passed, false)
  })
})
