import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { differencePixels, issueBounds, panTo, validProofImage } from '@/components/admin/proofs/proof-viewer-geometry'
import { ProofViewer } from '@/components/admin/proofs/proof-viewer'

describe('Shadow proof viewer', () => {
  it('maps baselines on the landscape 7 by 5 inch sheet to relative positions from the upper left', () => {
    for (const label of ['Text', 'Placement', 'Font']) {
      assert.deepEqual(issueBounds(label + ' (126.00, 90.00 pt)'), { x:0.25, y:0.75, w:0, h:0 })
    }
    assert.deepEqual(issueBounds('Text (0.00, 360.00 pt)'), { x:0, y:0, w:0, h:0 })
  })

  it('locates pixel boxes and individual changed pixels without expanding the evidence area', () => {
    assert.deepEqual(issueBounds('Pixels (126.00, 270.00 pt) to (378.00, 90.00 pt)'),
      { x:0.25, y:0.25, w:0.5, h:0.5 })
    assert.deepEqual(issueBounds('Pixels (0.25, 0.25 pt) to (0.25, 0.25 pt)'),
      { x:0.25/504, y:359.75/360, w:0, h:0 })
  })

  it('does not invent a position for whole-page, malformed or out-of-bounds issues', () => {
    for (const location of ['Verification', 'Image count', 'Text (NaN, 3 pt)', 'Text (-1, 3 pt)',
      'Text (0, 361 pt)', 'Placement (505, 1 pt)', 'Pixels (5, 2 pt) to (4, 1 pt)', 'Pixels (1, 1 pt) to (5, 9 pt)',
      'Font (123, 456 px)', 'Pixels (1, 1 pt)', 'Text (1, 2 pt) extra']) {
      assert.equal(issueBounds(location), null, location)
    }
  })

  it('keeps a selected point in view on linked panels even at page edges', () => {
    assert.equal(panTo(0.5, 900, 300), 300)
    assert.equal(panTo(0.97, 900, 300), 600)
    assert.equal(panTo(0.02, 900, 300), 0)
    assert.equal(panTo(0.8, 300, 300), 0)
  })

  it('marks subtle, high-contrast and alpha-only changes, keeping both sources unmodified', () => {
    const source = new Uint8ClampedArray([0,0,0,255, 0,0,0,255, 0,0,0,255, 0,0,0,255])
    const proof = new Uint8ClampedArray([0,0,0,255, 1,0,0,255, 255,255,255,255, 0,0,0,254])
    const result = differencePixels(source, proof)
    assert.equal(result.length, source.length)
    assert.notDeepEqual(result.slice(0,4), result.slice(4,8))
    assert.deepEqual(result.slice(4,8), result.slice(8,12))
    assert.deepEqual(result.slice(4,8), result.slice(12))
    assert.equal(source[4], 0)
    assert.equal(proof[4], 1)
    assert.throws(() => differencePixels(source, proof.slice(4)))
  })

  it('only admits inline PNGs and never loads a remote file from a review record', () => {
    assert.equal(validProofImage('data:image/png;base64,iVBORw0KGgo='), true)
    for (const src of [undefined, '', '//external.test', 'https://external.test/file.png', 'data:image/svg+xml;base64,AA==',
      'data:image/png;base64,', 'data:image/png;base64,x\n', 'data:image/png;base64,http://external.test/test.png']) {
      assert.equal(validProofImage(src),false)
    }
  })

  it('selects the page of a focused issue and surfaces missing proof pages', () => {
    const html=renderToStaticMarkup(createElement(ProofViewer,{
      original:['data:image/png;base64,iVBORw0KGgo=', 'data:image/png;base64,iVBORw0KGgo='],
      expected:[], received:[], focusIndex:0, onFocusIssue:()=>{},
      issues:[{ page:2, location:'Text (120.00, 144.00 pt)', severity:'D', expected:'Street', actual:'St' }],
    }))
    assert.match(html,/aria-pressed="true"[^>]*>Back/)
    assert.match(html,/No supplier proof/)
    assert.match(html,/Expected merge/)
  })
})
