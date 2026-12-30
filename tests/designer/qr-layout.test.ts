import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { describe, it } from 'mocha'
import QRCode from 'qrcode'
import { renderDesignToPdf } from '@/app/api/design/preview/_render/pdf-renderer'
import { specRectsPx } from '@/components/designer/mail-spec'
import { runPreflight } from '@/components/designer/preflight/preflight-rules'
import { qrBounds, qrPreview, qrSymbol, QrReview } from '@/components/designer/qr-layout'
import { TextReview } from '@/components/designer/text-review'
import { ArtworkReview } from '@/lib/assets/artwork-bytes'
import { approvedProducts, productionIssue, type PrintProduct } from '@/lib/orders/production-check'
import type { TrustedQuote } from '@/lib/orders/trusted-checkout'
import type { DesignElement, QrDesignElement } from '@/types/designer'
import { sample, testContext } from './image-samples'
import { readSample } from './qr-sample-reader'

const symbol = (changes: Partial<QrDesignElement> = {}): QrDesignElement => ({
  type: 'qr', id: 'code', name: 'Fictional code', value: 'proof-alpha', foreground: '#123', background: '#fff',
  x: 90, y: 120, width: 180, height: 90, zIndex: 2, ...changes,
})
const format = 'postcard_6x9'
const rects = specRectsPx(format, 'landscape')
const issues = (elements: DesignElement[], back = false) =>
  runPreflight(elements, { activePage: back ? 'back' : 'front', specRects: rects }).map(i => i.rule)
const render = (front: DesignElement[], back: DesignElement[] = []) =>
  renderDesignToPdf({ ...sample(front, back), formatId: format }, testContext, format, 'landscape')
const cover: DesignElement = {
  id: 'box', name: 'Mask', type: 'graphic', shape: 'rectangle', fill: '#ffffff',
  x: 140, y: 155, width: 30, height: 25, zIndex: 2,
}

describe('QR content, borders and proof review', () => {
  it('independently reads the final symbol for each mask on fictional text, Unicode and a URL', () => {
    for (const value of ['proof-alpha', 'dear-Rin', 'https://yls.invalid/code', 'letter-álamo',
      'https://example.invalid/detail-á']) for (const maskPattern of [0, 1, 2, 3, 4, 5, 6, 7] as const) {
      const m = QRCode.create(value, { maskPattern, errorCorrectionLevel: 'M' }).modules
      const dark = (y: number, x: number) => y >= 0 && y < m.size && x >= 0 && x < m.size && !!m.get(y, x)
      assert.equal(readSample(m.size, dark), value)
      assert.throws(() => readSample(m.size, (y, x) => (y === 8 && x === 2) !== dark(y, x)), /copies disagree/)
      assert.throws(() => readSample(m.size, (y, x) => x === -4 || dark(y, x)), /Quiet zone/)
    }
  })

  it('keeps the same pivot in wide, tall and rotated frames and accounts for the whole border', () => {
    const code = symbol()
    assert.deepEqual(qrBounds(code), { x: 135, y: 120, width: 90, height: 90 })
    assert.deepEqual(qrBounds(symbol({ width: 90, height: 180 })), { x: 90, y: 165, width: 90, height: 90 })
    const rotated = qrBounds(symbol({ rotation: -45 }))
    assert.ok(Math.abs(rotated.width - Math.SQRT2 * 90) < 1e-7)
    assert.equal(rotated.x + rotated.width / 2, 180)
    assert.equal(rotated.y + rotated.height / 2, 165)
    assert.deepEqual(issues([code]), [])
    assert.equal(qrPreview(symbol({ width: 29, height: 29 })).pending, false)
    assert.equal(qrPreview(symbol({ width: 28.99 })).pending, true)
    assert.equal(qrPreview(symbol({ width: 29, value: 'https://yls.invalid/code' })).pending, true)
    assert.equal(qrPreview(symbol({ opacity: 0.85 })).pending, false)
  })

  it('requires the actual recipient and holds incomplete, damaged, low contrast and dense inputs', async () => {
    const code = symbol({ value: 'dear-{{first_name}}' })
    assert.equal(qrPreview(code).pending, true)
    assert.deepEqual(issues([code]), ['qr-merge'])
    const ready = qrSymbol(code, testContext)
    assert.ok(!ready.pending)
    assert.equal(ready.content, 'dear-Rin')
    assert.equal(ready.dark, '#112233')
    assert.equal(ready.light, '#ffffff')
    assert.throws(() => qrSymbol(symbol({ ...code, width: 29 }), { values: { first_name: 'a'.repeat(200) } }), QrReview)
    for (const patch of [
      { foreground: '#fffefa' }, { foreground: '#fff', background: '#000' }, { background: 'invalid' },
      { opacity: 0.1 }, { width: 10 }, { width: 29, value: 'q'.repeat(100) }, { value: 'a'.repeat(4097) },
      { value: '{{street}}' }, { value: '{{property_address}}' }, { value: '{{first_name}}}' },
      { value: '\ud83d' }, { x: -94 }, { y: 0, rotation: 45 }, { zIndex: NaN },
      { hidden: 'true' as unknown as boolean },
    ]) {
      const item = symbol(patch)
      assert.ok(issues([item]).some(rule => rule.startsWith('qr-')))
      await assert.rejects(render([item]), ArtworkReview)
    }
    await assert.rejects(render([symbol({ value: 'hello-{{company}}' })]), ArtworkReview)
    assert.deepEqual(issues([symbol({ hidden: true, value: '' })]), [])
  })

  it('blocks overprinting in paint order and holds postal zones only where required', async () => {
    const code = symbol()
    for (const mask of [cover, { ...cover, zIndex: 4 }, { ...cover, x: 106, width: 28, strokeWidth: 4 }]) {
      assert.ok(issues([code, mask]).includes('qr-covered'))
      await assert.rejects(render([code, mask]), ArtworkReview)
    }
    for (const below of [{ ...cover, zIndex: 1 }, { ...cover, hidden: true }, { ...cover, x: 93 }]) {
      assert.deepEqual(issues([code, below]), [])
      await render([code, below])
    }
    await render([cover, code])
    await render([code], [cover])
    const stamp: DesignElement = { ...cover, type: 'postage', kind: 'stamp', zIndex: 1 }
    assert.ok(issues([stamp, code]).includes('qr-postage'))
    await assert.rejects(render([stamp, code]), ArtworkReview)
    const touching = symbol({ x: 500, y: 300, rotation: 45 })
    assert.deepEqual(issues([touching]), [])
    assert.ok(issues([touching], true).includes('mailing-area'))
    await assert.rejects(render([], [touching]), ArtworkReview)
    await render([touching], [])
    const pilot = { specRects: specRectsPx('postcard_4x6', 'landscape') }
    assert.ok(runPreflight([code], pilot).some(issue => issue.rule === 'postcard-qr-review'))
    assert.deepEqual(runPreflight([{ ...code, hidden: true }], pilot), [])
    await assert.rejects(renderDesignToPdf(sample([], [symbol({ x: 185, y: 200 })]),
      testContext, 'postcard_4x6', 'landscape'), ArtworkReview)
  })

  it('holds strokes rotated into the border and copy overflowing from an earlier line', async () => {
    const outline: DesignElement = {
      ...cover, type: 'graphic', shape: 'rectangle', x: 100, y: 100, width: 100, height: 100,
      rotation: 45, strokeWidth: 24, fill: '#000000', zIndex: 3,
    }
    const adjacent = symbol({ x: 135, y: 233, width: 29, height: 29 })
    assert.ok(issues([adjacent, outline]).includes('qr-covered'))
    await assert.rejects(render([adjacent, outline]), ArtworkReview)
    await render([adjacent, { ...outline, zIndex: 1 }])
    await render([{ ...adjacent, y: 239 }, outline])
    const code = symbol({ x: 70, y: 95, width: 90, height: 90 })
    const text: DesignElement = {
      type: 'text', id: 'copy', name: 'Lines', x: 70, y: 55, width: 125, height: 20,
      content: 'AAA\nBBB\nCCC\nDDD\nEEE\nFFF', fontSize: 16, fontWeight: 'normal', zIndex: 2,
    }
    const pilot = { specRects: specRectsPx('postcard_4x6', 'landscape') }
    const proof = (items: DesignElement[]) =>
      renderDesignToPdf(sample(items), testContext, 'postcard_4x6', 'landscape')
    assert.ok(runPreflight([code, text], pilot).some(item => item.rule === 'text-fit'))
    await assert.rejects(proof([code, text]), TextReview)
    await assert.rejects(proof([code, { ...text, content: '{{first_name}}', width: 10 }]), TextReview)
    await proof([text, code])
    await proof([code, { ...text, height: 35, content: 'One line' }])
  })

  it('checks each print side independently without qualifying a product or a personalized batch', () => {
    const product: PrintProduct = {
      format, revision: 'example', vendor: 'test', channel: 'email', printerInstructions: 'Fictional only',
      stock: 'standard_14pt', finish: 'matte', postage: 'first_class_forever',
      orientation: 'landscape', minimum: 1, maximum: 10,
    }
    const review = (front: DesignElement[], back: DesignElement[]) => productionIssue({
      recordCount: 2, mailingOptions: {
        mailPieceFormat: format, serviceLevel: 'full_service', includePostage: true,
        paperStock: product.stock, finish: product.finish, postageType: product.postage,
      }, snapshot: {
        designAndContent: { design: { designJson: { ...sample(front, back), formatId: format } } },
        fulfillmentRecipients: [{ first_name: 'Rin' }, { first_name: 'Sam' }],
      },
    } as unknown as TrustedQuote, product)
    assert.deepEqual(approvedProducts, [])
    assert.equal(review([symbol()], [cover]), null)
    assert.match(review([symbol(), cover], []) ?? '', /warnings/)
    assert.match(review([], [symbol({ x: 600, y: 401 })]) ?? '', /warnings/)
    assert.match(review([symbol({ value: 'hi-{{first_name}}' })], []) ?? '', /personalizes/)
    assert.deepEqual(approvedProducts, [])
  })

  it('clears earlier codes on editing and verifies locks, focus and reopening', function () {
    this.timeout(60000)
    const result = execFileSync(process.execPath, [
      '-r', './tests/setup/register.js', 'tests/designer/qr-editor.fixture.ts',
    ], { stdio: 'pipe', encoding: 'utf8', timeout: 50000, windowsHide: true })
    assert.match(result, /Verified QR editing and recovery/)
  })
})
