import { describe, it } from 'mocha'
import { strict as assert } from 'assert'
import { runPreflight } from '../../components/designer/preflight/preflight-rules'
import { specRectsPx } from '../../components/designer/mail-spec'
import type { DesignElement, TextDesignElement } from '../../types/designer'

const spec = specRectsPx('postcard_4x6', 'portrait')

function el(p: Partial<DesignElement> & { id: string; type: DesignElement['type'] }): DesignElement {
  return { name: p.id, x: 100, y: 100, width: 80, height: 40, zIndex: 1, ...p } as DesignElement
}

describe('runPreflight', () => {
  it('flags a short postcard text box before its descenders cross the margin or address area', () => {
    const specRects = specRectsPx('postcard_4x6', 'landscape')
    for (const activePage of ['front','back'] as const) {
      const line: TextDesignElement = { id:'headline', name:'Headline', type:'text', zIndex:1,
        x:300, y:activePage === 'back' ? 25 : 217, width:160, height:158,
        content:'g', fontSize:150, fontWeight:'normal', lineHeight:1 }
      const issues = runPreflight([line], { specRects, activePage })
      assert.deepEqual(issues.map(i => [i.rule, i.severity]), [['postcard-text-height','error']])
      assert.deepEqual(runPreflight([{ ...line, fontSize:120 }], { specRects, activePage }), [])
      assert.deepEqual(runPreflight([line], { specRects: specRectsPx('postcard_6x9','landscape'), activePage }), [])
    }
  })

  it('reserves sender, postage and both delivery areas only on the 4 x 6 landscape back', () => {
    const specRects = specRectsPx('postcard_4x6', 'landscape')
    const artwork = [[40,40], [515,40], [550,340], [110,190]].map(([x,y],i) =>
      el({ id: String(i), type: 'graphic', x, y, width: 20, height: 20 }))
    const issues = runPreflight(artwork, { specRects, activePage: 'back' })
    assert.deepEqual(issues.map(issue => issue.elementId), ['0', '1', '2', '3'])
    assert.ok(issues.every(issue => issue.rule === 'mailing-area' && issue.severity === 'error'))
    assert.match(issues[1].message, /postage/)
    assert.deepEqual(runPreflight(artwork, { specRects, activePage: 'front' }), [])
    assert.deepEqual(runPreflight(artwork, { specRects: specRectsPx('postcard_6x9', 'landscape'), activePage: 'back' }), [])
    assert.deepEqual(runPreflight([artwork[0]], { specRects: spec, activePage: 'back' }), [])
    assert.deepEqual(runPreflight([{ ...artwork[1], hidden: true }, { ...artwork[1], x: 475 }],
      { specRects, activePage: 'back' }), [])
  })

  it('flags placeholder image, empty text, and tiny font', () => {
    const issues = runPreflight(
      [
        el({ id: 'ph', type: 'image', src: 'placeholder:Logo' }),
        el({ id: 'txt', type: 'text', content: '   ', fontSize: 18, fontWeight: 'normal' }),
        el({ id: 'small', type: 'text', content: 'hi', fontSize: 4, fontWeight: 'normal' }),
      ],
      { specRects: spec },
    )
    assert.ok(issues.some((i) => i.elementId === 'ph' && i.rule === 'placeholder'))
    assert.ok(issues.some((i) => i.elementId === 'txt' && i.rule === 'empty-text'))
    assert.ok(issues.some((i) => i.elementId === 'small' && i.severity === 'error' && i.rule === 'tiny-font'))
  })

  it('flags content outside the safe area', () => {
    const outside = el({ id: 'oob', type: 'graphic', x: 0, y: 0, width: 5, height: 5, shape: 'rectangle', fill: '#000' } as Partial<DesignElement> & { id: string; type: 'graphic' })
    const issues = runPreflight([outside], { specRects: spec })
    assert.ok(issues.some((i) => i.elementId === 'oob' && i.rule === 'out-of-safe'))
  })

  it('flags a low-resolution image (natural px < required at 300 DPI)', () => {
    const issues = runPreflight([el({ id: 'img', type: 'image', src: 'http://x/p.png', width: 200, height: 200 })], {
      specRects: spec,
      naturalSizes: { img: { w: 100, h: 100 } }, // need ~600px (200/100in*300)
    })
    assert.ok(issues.some((i) => i.elementId === 'img' && i.rule === 'low-dpi' && i.severity === 'error'))
  })

  it('flags unknown personalization tokens', () => {
    const issues = runPreflight(
      [el({ id: 't', type: 'text', content: 'Hi {{first_name}} {{bogus_field}}', fontSize: 16, fontWeight: 'normal' })],
      { specRects: spec, knownTokens: new Set(['first_name']) },
    )
    assert.ok(issues.some((i) => i.rule === 'unknown-token' && i.message.includes('bogus_field')))
    assert.ok(!issues.some((i) => i.message.includes('first_name')))
  })

  it('returns no issues for a clean element', () => {
    const issues = runPreflight(
      [el({ id: 'ok', type: 'text', x: 150, y: 200, width: 100, height: 30, content: 'Hello', fontSize: 16, fontWeight: 'normal' })],
      { specRects: spec },
    )
    assert.equal(issues.length, 0)
  })
})
