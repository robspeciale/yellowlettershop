import { strict as assert } from 'node:assert'
import { sampleYellowLetter } from './yellow-letter-sample'

describe('P0.9 Yellow Letter invitation envelope', () => {
  it('folds the portrait sheet vertically first and horizontally second without certifying physical fit', () => {
    const sample = sampleYellowLetter()
    const { letter } = sample
    assert.deepEqual(letter.paperOptions, ['canary-yellow notepad paper', 'white paper'])
    assert.equal(sample.designAndContent.design.designJson.orientation, 'portrait')
    assert.deepEqual(letter.sheet, { orientation:'portrait', widthIn:8.5, heightIn:11 })
    assert.deepEqual(letter.folds, [
      { crease:'vertical', edges:['left','right'], parallelTo:'11-inch edge', widthIn:4.25, heightIn:11 },
      { crease:'horizontal', edges:['top','bottom'], perpendicularTo:'first crease', widthIn:4.25, heightIn:5.5 },
    ])
    const [first, second] = letter.folds
    assert.equal(first.widthIn, letter.sheet.widthIn / 2)
    assert.equal(first.heightIn, letter.sheet.heightIn)
    assert.equal(second.widthIn, first.widthIn)
    assert.equal(second.heightIn, first.heightIn / 2)
    assert.deepEqual(letter.nominalFinished, { widthIn:4.25, heightIn:5.5 })
    assert.equal(letter.envelopeFit, 'unverified')
    assert.equal(letter.supplierProcedure, 'unverified')
  })

  for (const [preferred, other] of [['A6','A7'], ['A7','A6']] as const) {
    it('shows the approved note for ivory ' + preferred + ' and checks both stocks before substitution', () => {
      const note = preferred === 'A6'
        ? 'If ivory A6 is out of stock, we’ll use ivory A7 so your order can move ahead.'
        : 'If ivory A7 is out of stock, we’ll use ivory A6 so your order can move ahead.'
      for (const requested of ['available', 'confirmed-out', 'unknown', undefined] as const) {
        for (const alternate of ['available', 'confirmed-out', 'unknown', undefined] as const) {
          const stock = { [preferred]:requested, [other]:alternate }
          const order = sampleYellowLetter(stock, { preferred })
          assert.equal(order.envelope.label, 'Ivory invitation envelope')
          assert.equal(order.envelope.note, note)
          const expected = requested === 'available' ? preferred
            : requested === 'confirmed-out' && alternate === 'available' ? other : null
          assert.equal(order.envelope.selected, expected)
          assert.equal(order.envelope.layoutReview, expected)
          const required = sampleYellowLetter(stock, { preferred, mustHave:true })
          assert.equal(required.envelope.selected, null)
          assert.equal(required.envelope.preferred, preferred)
          assert.equal(required.envelope.note, null)
          assert.equal(required.hold, 'required size needs manual review')
          assert.equal(required.released, false)
        }
      }
    })
  }
  it('requests a windowless ivory A6 even when A7 is also available', () => {
    const sample = sampleYellowLetter({ A6:'available', A7:'available' })
    assert.equal(sample.envelope.preferred, 'A6')
    assert.equal(sample.envelope.selected, 'A6')
    assert.equal(sample.envelope.color, 'ivory')
    assert.equal(sample.envelope.window, false)
    assert.equal(sample.envelope.type, 'invitation')
    assert.deepEqual(sample.letter.folds.map(step => step.crease), ['vertical', 'horizontal'])
    assert.equal(sample.letter.fold, 'quarter-fold')
    assert.equal(sample.designAndContent.design.designJson.templateId, 'yellow-letter')
    assert.equal(sample.dataAndMapping.listData.manualRecords.length, 1)
  })

  it('requires a confirmed A6 stockout and available ivory A7, with a new layout check', () => {
    const original = sampleYellowLetter({ A6:'available' })
    const fallback = sampleYellowLetter({ A6:'confirmed-out', A7:'available' })
    assert.equal(fallback.envelope.selected, 'A7')
    assert.equal(fallback.envelope.color, 'ivory')
    assert.equal(fallback.envelope.window, false)
    assert.equal(fallback.envelope.layoutReview, 'A7')
    assert.notEqual(fallback.envelope.layoutReview, original.envelope.layoutReview)
    assert.equal(fallback.envelope.approvedArtwork, null)
    assert.deepEqual(fallback.letter, original.letter)
    assert.equal(fallback.hold, 'manual layout and supplier review')
  })

  it('keeps the A6 preference and holds when stock is unknown, missing or insufficient', () => {
    for (const input of [
      {}, { A7:'available' }, { A6:'unknown', A7:'available' }, { A6:'confirmed-out' },
      { A6:'confirmed-out', A7:'unknown' }, { A6:'confirmed-out', A7:'confirmed-out' },
    ] as const) {
      const order = sampleYellowLetter(input)
      assert.equal(order.envelope.preferred, 'A6')
      assert.equal(order.envelope.selected, null)
      assert.equal(order.envelope.layoutReview, null)
      assert.equal(order.hold, 'stock unknown or unavailable')
    }
  })

  it('cannot turn any example into a quote, printer package or approval', () => {
    for (const input of [undefined, { A6:'available' }, { A6:'confirmed-out', A7:'available' }] as const) {
      const order = sampleYellowLetter(input)
      assert.equal(order.productionApproval, 'manual-required')
      assert.equal(order.released, false)
      assert.equal(order.supplierProduct, null)
      assert.equal(order.quote, null)
      assert.equal(order.envelope.approvedArtwork, null)
      assert.ok(order.hold)
    }
  })
})
