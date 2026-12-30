import { describe, it } from 'mocha'
import { strict as assert } from 'assert'
import {
  createDesignerDocument,
  DESIGN_TEMPLATES,
} from '../../components/designer/designer-templates'
import { MAIL_FORMATS, canvasSizePx } from '../../components/designer/mail-spec'

describe('createDesignerDocument — format assignment + coord remap', () => {
  it('assigns a valid per-template formatId (postcard vs letter)', () => {
    assert.equal(createDesignerDocument('postcard-offer').formatId, 'postcard_6x9')
    assert.equal(createDesignerDocument('yellow-letter').formatId, 'letter_8_5x11')
    assert.equal(createDesignerDocument('real-estate-flyer').formatId, 'letter_8_5x11')
  })

  it('default document has a formatId that is a real MAIL_FORMATS key', () => {
    const doc = createDesignerDocument()
    assert.ok(doc.formatId && doc.formatId in MAIL_FORMATS)
    assert.equal(doc.orientation, 'portrait')
  })

  it('remaps every template element inside the target canvas bounds', () => {
    for (const tpl of DESIGN_TEMPLATES) {
      const doc = createDesignerDocument(tpl.id)
      const size = canvasSizePx(doc.formatId!, 'portrait')
      for (const page of ['front', 'back'] as const) {
        for (const el of doc.pages[page]) {
          assert.ok(el.x >= 0 && el.y >= 0, `${tpl.id}/${el.id} origin >= 0`)
          assert.ok(
            el.x + el.width <= size.width + 0.001,
            `${tpl.id}/${el.id} within width`,
          )
          assert.ok(
            el.y + el.height <= size.height + 0.001,
            `${tpl.id}/${el.id} within height`,
          )
        }
      }
    }
  })

  it('preserves element identity/content through the remap', () => {
    const doc = createDesignerDocument('yellow-letter')
    const greeting = doc.pages.front.find((e) => e.id === 'letter-greeting')
    assert.ok(greeting)
    assert.equal((greeting as { content?: string }).content, 'Dear {{first_name}},')
  })

  it('fits both sides directly to the chosen canvas and holds unknown templates', () => {
    for (const formatId of ['postcard_4x6', 'postcard_6x9', 'postcard_6x11', 'letter_8_5x11'] as const) {
      for (const orientation of ['portrait', 'landscape'] as const) {
        const target = canvasSizePx(formatId, orientation)
        for (const template of DESIGN_TEMPLATES) {
          const doc = createDesignerDocument(template.id, { formatId, orientation })
          assert.equal(doc.formatId, formatId)
          assert.equal(doc.orientation, orientation)
          for (const page of ['front', 'back'] as const) {
            assert.equal(doc.pages[page].length, template.pages[page].length)
            doc.pages[page].forEach((element, index) => {
              const original = template.pages[page][index]
              assert.equal(element.id, original.id)
              assert.ok(Math.abs(element.x - original.x * target.width / 862) < 1e-8)
              assert.ok(Math.abs(element.y - original.y * target.height / 1112) < 1e-8)
            })
          }
        }
      }
    }
    for (const value of ['missing', '', 'constructor', 'toString']) {
      assert.throws(() => createDesignerDocument(value), /template/i)
    }
  })
})
