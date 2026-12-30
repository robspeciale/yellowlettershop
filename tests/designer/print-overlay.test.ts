import { strict as assert } from 'node:assert'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { JSDOM } from 'jsdom'
import { describe, it } from 'mocha'
import { PrintOverlay } from '@/components/designer/canvas/print-overlay'
import { canvasGuides, specRectsPx, type MailFormatId } from '@/components/designer/mail-spec'
import { runPreflight } from '@/components/designer/preflight/preflight-rules'
import type { DesignElement } from '@/types/designer'

function overlay(format: MailFormatId, back: boolean) {
  const guides = canvasGuides(specRectsPx(format, 'landscape'), back ? 'back' : 'front')
  return JSDOM.fragment(renderToStaticMarkup(createElement(PrintOverlay, { specRects: guides })))
}

describe('Nonprinting mailing guides', () => {
  it('marks delivery and barcode clearance only on the back', () => {
    for (const format of ['postcard_4x6', 'postcard_6x9', 'postcard_6x11'] as const) {
      assert.equal(overlay(format, false).querySelectorAll('[data-mail-area]').length, 0)
      const side = overlay(format, true)
      const address = side.querySelector<HTMLElement>('[data-mail-area="delivery address"]')!
      assert.match(address.textContent ?? '', /address and barcode/i)
      assert.equal(address.style.width, '400px')
      assert.equal(address.style.height, '200px')
      const { trim } = specRectsPx(format, 'landscape')
      assert.equal(parseFloat(address.style.left) + 400, trim.w)
      assert.equal(parseFloat(address.style.top) + 200, trim.h)
      assert.equal(side.querySelectorAll('[data-mail-area="postage"]').length, Number(format === 'postcard_4x6'))
      assert.equal(side.querySelectorAll('[data-mail-area="return address"]').length, Number(format === 'postcard_4x6'))
      assert.equal(specRectsPx(format, 'portrait').reservedBack, undefined)
    }
    assert.equal(overlay('letter_8_5x11', true).querySelectorAll('[data-mail-area]').length, 0)
  })

  it('flags a one-pixel overlap only on the back without inferring a postage position', () => {
    for (const format of ['postcard_6x9', 'postcard_6x11'] as const) {
      const specRects = specRectsPx(format, 'landscape')
      const item = { id: 'one', type: 'text', name: 'Fictional text', content: 'Example',
        x: specRects.trim.w - 480, y: 405, width: 80, height: 33, fontSize: 12 } as DesignElement
      const check = (part: DesignElement, side: 'front' | 'back') =>
        runPreflight([part], { specRects, activePage: side }).filter(issue => issue.rule === 'mailing-area')
      assert.equal(check(item, 'back').length, 0)
      const over = { ...item, x: item.x + 1 }
      assert.equal(check(over, 'back')[0].severity, 'error')
      assert.equal(check(over, 'front').length, 0)
      assert.equal(check({ ...item, x: specRects.trim.w - 135, y: 44 }, 'back').length, 0)
    }
  })
})
