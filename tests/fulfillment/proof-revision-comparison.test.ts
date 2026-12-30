import { strict as assert } from 'node:assert'
import { PDFDocument } from 'pdf-lib'
import { pinProofComparison, proofDifferences } from '@/lib/fulfillment/proof-revision-comparison'
import type { ProofComparison, ProofPage } from '@/lib/fulfillment/proof-comparison'

type Issue = ProofComparison['issues'][number]

describe('Fictional proof revision history', () => {
  const moved: Issue = { page: 1, location: 'Placement (62, 180 pt)', expected: '62', actual: '58', severity: 'D' }
  const color: Issue = { page: 1, location: 'Pixels (80, 70 pt) to (90, 50 pt)',
    expected: 'Unchanged disclosure', actual: 'Color changed', severity: 'D' }
  const unit: Issue = { page: 2, location: 'Text (206, 101 pt)', expected: 'Unit 4', actual: '', severity: 'D' }

  it('keeps a recurring defect distinct from a new defect and a failed correction', () => {
    const secondMove = { ...moved, actual: '64' }
    const stillMissing = { ...unit, actual: 'Unit 9' }
    const back = { ...color, page: 2 }
    assert.deepEqual(proofDifferences([[moved, unit], [unit, color]], [secondMove, stillMissing, back]), {
      resolved: [color], remaining: [stillMissing], reintroduced: [secondMove], introduced: [back],
    })
    assert.deepEqual(proofDifferences([[moved], [], []], [moved]), {
      resolved: [], remaining: [], reintroduced: [moved], introduced: [],
    })
  })

  it('pairs each discrepancy at most once, even for identical labels and coordinates', () => {
    const copy = { ...moved, actual: '60' }
    assert.deepEqual(proofDifferences([[moved, copy]], [moved]), {
      resolved: [copy], remaining: [moved], reintroduced: [], introduced: [],
    })
    assert.deepEqual(proofDifferences([[moved]], [moved, copy]), {
      resolved: [], remaining: [moved], reintroduced: [], introduced: [copy],
    })
  })
})

describe('Pinned comparison layout', () => {
  const approvedCsv = 'First,Last,address,address2,City,State,zip,Company\nCasey,Sample,1 Test St,,Boston,MA,02108,\n'
  const strip = { name:'Left', page:1 as const, x:0, y:0, width:2, height:5 }
  const right = { ...strip, name:'Right', x:2 }
  let original: Uint8Array
  before(async () => {
    const doc = await PDFDocument.create()
    for (let i=0; i<2; i++) {
      const page = doc.addPage([504,360])
      page.setTrimBox(36,36,432,288)
      page.setBleedBox(27,27,450,306)
    }
    original = await doc.save()
  })

  // The PDF.js exercise in fictional-proof-revisions.mjs checks real rendered files.
  // Use exact RGBA values here to probe the global tolerance across region boundaries.
  function decoder() {
    let calls = 0
    const text = (value:string,x:number,y:number) => ({value,x,y,width:40,height:10,font:'Helvetica'})
    const page = (): ProofPage => ({width:1008,height:720,images:0,
      text:[text('Fixed text',72,240)],pixels:new Uint8Array(1008*720*4).fill(255)})
    return async () => {
      const source = calls++ % 3
      const front = page(), back = page()
      if (source !== 0) {
        back.text.push(text('POSTAGE',400,280),text('Casey Sample',200,146),
          text('1 Test St',200,132),text('Boston MA 02108',200,118))
        for (const [x,y] of [[400,280],[200,146],[200,72]]) back.pixels[((720-y*2)*1008+x*2)*4] = 0
      }
      if (source === 2) {
        for (const x of [1,3,4,7,8]) front.pixels[(719*1008+x)*4] = 254
      }
      return [front,back]
    }
  }

  it('counts every pixel once, including uncovered areas, and uses one pinned tolerance', async () => {
    const options = { approvedCsv, expectedMergedPdf:original.slice(), decode:decoder(),
      tolerances:{maxSpecks:4}, pixelRegions:[{...strip},{...right}] }
    const approved = original.slice()
    const compare = pinProofComparison(approved, options)
    approved.fill(0)
    options.expectedMergedPdf.fill(0)
    options.approvedCsv = ''
    options.tolerances.maxSpecks = 8
    options.pixelRegions[0].name = 'Replaced label'
    for (let revision=1; revision<=2; revision++) {
      const result = await compare(original, original)
      assert.equal(result.grade, 'C')
      assert.deepEqual(result.pixelEvidence, {total:5, peak:1, critical:false})
      assert.deepEqual(result.issues.map(i=>i.expected), ['Unchanged Left','Unchanged Right','Unchanged'])
      assert.deepEqual(result.issues.map(i=>i.actual.split(' ')[0]), ['2','2','1'])
      assert.ok(result.issues.every(i=>i.severity==='C'))
    }
    const changed = await compare(approved, original)
    assert.equal(changed.grade, 'E')
    assert.match(changed.issues[0].actual, /original customer approval/)
  })

  it('holds duplicate labels, overlaps and invalid regions before rendering', async () => {
    for (const invalid of [{...right, name:strip.name},{...right, x:1},{...right, x:503},
      {...right, y:-1},{...right, width:0},{...right, height:NaN}]) {
      let rendered = false
      const compare = pinProofComparison(original, {approvedCsv, expectedMergedPdf:original,
        pixelRegions:[strip,invalid], decode:async () => { rendered = true; return [] }})
      const result = await compare(original, original)
      assert.equal(result.grade, 'E')
      assert.match(result.issues[0].actual, /proof regions/)
      assert.equal(rendered, false)
    }
  })
})
