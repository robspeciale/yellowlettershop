import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { describe, it } from 'mocha'
import { runPreflight } from '@/components/designer/preflight/preflight-rules'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { JSDOM } from 'jsdom'
import { PDFDocument } from 'pdf-lib'
import { PageBackgroundLayer } from '@/components/designer/page-background-layer'
import { DESIGN_PPI, specRectsPx } from '@/components/designer/mail-spec'
import { renderDesignToPdf } from '@/app/api/design/preview/_render/pdf-renderer'
import { privateSource } from '@/lib/assets/design-source'
import { pageOriginals } from '@/lib/assets/editor-originals'
import { imageLimits } from '@/lib/assets/artwork-limits'
import { element, pixel, sample, testContext } from './image-samples'

describe('Private images in the editor', () => {
  const id = randomUUID()
  const source = privateSource({ id, sha256: 'a'.repeat(64) })
  const a = element(source.src, source)
  const b = element(source.src, { ...source, id: 'second' })
  const key = id + '.' + 'a'.repeat(64)
  const bg = { image: { ...source, fit: 'cover' as const } }

  it('collects one entry for a repeated original across the visible placements and background', () => {
    assert.equal(pageOriginals([a, b], bg), key)
    assert.equal(pageOriginals([b, a]), key)
    assert.equal(pageOriginals([a]), key)
    assert.equal(pageOriginals([], bg), key)
    assert.equal(pageOriginals([element(), { ...a, hidden: true }]), '')
    assert.equal(pageOriginals([{ ...a, assetId: 'bad', hidden: true }], bg), key)
  })

  it('holds ambiguous originals and limits repeated placements', () => {
    const count = imageLimits.placements
    assert.equal(pageOriginals(Array(count).fill(a)), key)
    assert.equal(pageOriginals(Array(count).fill(a), bg), null)
    assert.equal(pageOriginals([a, { ...b, ...privateSource({ id, sha256: 'b'.repeat(64) }) }]), null)
    for (const change of [
      { assetId: randomUUID() }, { assetId: undefined }, { sourceUrl: pixel }, { src: pixel },
      { src: 'blob:unused' }, { src: 'https://example.invalid/file' },
    ]) assert.equal(pageOriginals([{ ...a, ...change }]), null)
  })

  it('does not confuse visible images with print eligibility or mailing clearance', () => {
    const front = specRectsPx('postcard_4x6', 'landscape')
    const background = { image: { src: pixel, fit: 'cover' as const } }
    const forPrint = { specRects: front, background }
    const code = (result: ReturnType<typeof runPreflight>) => result.map(issue => issue.rule)
    assert.deepEqual(code(runPreflight([], { ...forPrint, activePage: 'front' })), ['postcard-image-review'])
    assert.deepEqual(code(runPreflight([], { ...forPrint, activePage: 'back' })), ['postcard-image-review', 'postcard-back'])
    assert.deepEqual(code(runPreflight([], { specRects: front, background: { color: '#EEEEDD' }, activePage: 'back' })),
      ['postcard-back'])
    assert.deepEqual(runPreflight([{ ...a, hidden: true }], { specRects: front }), [])
    const large = specRectsPx('postcard_6x9', 'landscape')
    assert.deepEqual(code(runPreflight([], { background, specRects: large, activePage: 'back' })), ['background-mailing-area'])
    assert.deepEqual(code(runPreflight([], { background, specRects: large, backgroundPixels: { w: 250, h: 250 } })),
      ['background-resolution'])
    assert.deepEqual(runPreflight([], { background, specRects: large, backgroundPixels: { w: 3000, h: 3000 } }), [])
  })

  it('checks the printed scale of contained and covered images and flags invisible placements', () => {
    const layer = element(pixel, { id: 'banner', width: 100, height: 100 })
    const naturalSizes = { banner: { w: 600, h: 100 } }
    assert.deepEqual(runPreflight([{ ...layer, fit: 'contain' }], { naturalSizes }), [])
    assert.deepEqual(runPreflight([layer], { naturalSizes }), [])
    const issues = runPreflight([{ ...layer, fit: 'cover' }], { naturalSizes })
    assert.deepEqual(issues.map(issue => issue.rule), ['low-dpi'])
    const background = { image: { src: pixel, opacity: 0, fit: 'cover' as const } }
    assert.deepEqual(runPreflight([{ ...layer, opacity: 0 }], { background })
      .map(issue => issue.rule), ['background-opacity', 'image-opacity'])
  })

  it('fits both sides to the same bleed area as the PDF, with or without crop marks', async () => {
    for (const orientation of ['landscape', 'portrait'] as const) {
      const rects = specRectsPx('postcard_4x6', orientation)
      const doc = sample()
      doc.orientation = orientation
      doc.backgrounds = { front: { image: { src: pixel, fit: 'cover' } }, back: { image: { src: pixel, fit: 'contain' } } }
      for (const addCropMarks of [true, false]) {
        const bytes = await renderDesignToPdf(doc, testContext, 'postcard_4x6', orientation, { addCropMarks })
        const pdf = await PDFDocument.load(bytes)
        for (const [index, background] of [doc.backgrounds.front, doc.backgrounds.back].entries()) {
          const page = pdf.getPage(index)
          const trim = page.getTrimBox(), bleed = page.getBleedBox()
          const markup = renderToStaticMarkup(createElement(PageBackgroundLayer, { background, bleed: rects.bleed }))
          const dom = new JSDOM(markup)
          const frame = dom.window.document.querySelector('div')!.style
          const picture = dom.window.document.querySelector('img')!
          assert.ok(picture.classList.contains(index ? 'object-contain' : 'object-cover'))
          const toPixels = (value: number) => Number((value * DESIGN_PPI / 72).toFixed(3)) + 'px'
          assert.equal(frame.left, toPixels(bleed.x - trim.x))
          assert.equal(frame.top, toPixels(trim.y + trim.height - bleed.y - bleed.height))
          assert.equal(frame.width, toPixels(bleed.width))
          assert.equal(frame.height, toPixels(bleed.height))
          dom.window.close()
        }
      }
    }
  })

  it('keeps visible originals private through page changes, decode, retry, expiry and account switches', function () {
    this.timeout(90000)
    const output = execFileSync(process.execPath, [
      '-r', './tests/setup/register.js', 'tests/designer/private-editor.fixture.ts',
    ], { timeout: 80000, stdio: 'pipe', encoding: 'utf8', windowsHide: true })
    assert.match(output, /Verified protected editor display/)
  })
})
