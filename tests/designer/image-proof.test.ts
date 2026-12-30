import { strict as assert } from 'node:assert'
import { mock } from 'node:test'
import { describe, it } from 'mocha'
import { decodePDFRawStream, PDFArray, PDFDocument, PDFRawStream } from 'pdf-lib'
import type { DesignerDocument, QrDesignElement } from '@/types/designer'
import { renderDesignToPdf } from '@/app/api/design/preview/_render/pdf-renderer'
import { ArtworkReview } from '@/lib/assets/artwork-bytes'
import { normalizeProofDocument } from '@/components/designer/design-document'
import { imageLimits } from '@/lib/assets/artwork-limits'
import { element, imageData, malformedImage, pixel, sample, testContext } from './image-samples'

const render = (doc: DesignerDocument) => renderDesignToPdf(doc, testContext, 'postcard_4x6', 'landscape')
function qr(value: string): QrDesignElement {
  return { id: 'qr', type: 'qr', name: 'Code', value, foreground: '#112233', background: '#ffffff',
    x: 210, y: 45, width: 100, height: 100, zIndex: 4 }
}

async function operators(doc: DesignerDocument) {
  const pdf = await PDFDocument.load(await render(doc))
  return pdf.getPages().map(page => {
    const content = page.node.Contents()
    assert.ok(content instanceof PDFArray)
    return Array.from({ length: content.size() }, (_, i) => new TextDecoder().decode(
      decodePDFRawStream(content.lookup(i, PDFRawStream)).decode(),
    )).join('\n')
  })
}

describe('Complete image proofs', () => {
  it('blocks an invalid element or background on either side without fetching a supplied address', async () => {
    let fetches = 0
    mock.method(globalThis, 'fetch', async () => { fetches++; throw Error('No outbound transport') })
    try {
      for (const src of ['https://fictional.invalid/image', 'blob:temporary', 'placeholder:Image',
        '', '/assets/images/unknown', malformedImage, 'data:image/png;base64,bm90LWEtcG5n']) {
        await assert.rejects(render(sample([element(src)])), ArtworkReview)
        await assert.rejects(render(sample([element()], [element(src)])), ArtworkReview)
        for (const side of ['front', 'back']) {
          await assert.rejects(render({ ...sample(), backgrounds: { [side]: { image: { src, fit: 'contain' } } } }), ArtworkReview)
        }
      }
      assert.equal(fetches, 0)
    } finally { mock.restoreAll() }
  })

  it('holds inconsistent image identities and unsupported placement values', async () => {
    for (const change of [{ assetId: 'unverified' }, { sourceUrl: 'https://fictional.invalid/earlier' }, { width: 0 },
      { height: -1 }, { opacity: 0 }, { opacity: 2 }, { opacity: NaN }, { x: Infinity }, { rotation: NaN },
      { fit: 'wrong' }, { hidden: 'false' }, { height: '2' }]) {
      const media = { ...element(), ...change } as ReturnType<typeof element>
      await assert.rejects(render(sample([media])), ArtworkReview)
    }
    const bg = { src: pixel, opacity: -1, fit: 'cover' } as const
    await assert.rejects(render({ ...sample(), backgrounds: { back: { image: bg } } }), ArtworkReview)
  })

  it('keeps both legacy backgrounds and holds ambiguous or incomplete artwork', async () => {
    const normalize = (backgrounds: unknown) => normalizeProofDocument({
      formatId: 'postcard_4x6', orientation: 'landscape', elements: [], backgrounds,
    })
    const side = { image: { src: pixel, fit: 'cover' } }
    const [front, back] = await operators(normalize({ front: side, back: side }))
    for (const page of [front, back]) assert.match(page, / Do$/m)
    for (const backgrounds of [null, [], { other: side }, { back: null }, { front: { img: side.image } },
      { back: { image: { src: 'placeholder:Logo', fit: 'contain' } } }, { front: { image: { opacity: 1 } } }]) {
      await assert.rejects(render(normalize(backgrounds)), ArtworkReview)
    }
    for (const type of [undefined, 'imge', 'postage']) {
      const ambiguous = { ...element(), type } as unknown as ReturnType<typeof element>
      await assert.rejects(render(sample([ambiguous])), ArtworkReview)
    }
  })

  it('keeps valid shorthand colors and rejects invisible or off-sheet codes', async () => {
    const code = { ...qr('visible'), foreground: '#123', background: '#fff' }
    assert.match((await operators(sample([code])))[0], / Do$/m)
    for (const change of [{ opacity: 0 }, { foreground: '#FFFFFF' }, { foreground: '#fff' }, { foreground: '#FF' },
      { y: 6000 }, { x: -2000, rotation: 45 }]) {
      await assert.rejects(render(sample([{ ...code, ...change }])), ArtworkReview)
    }
    assert.doesNotMatch((await operators(sample([{ ...code, opacity: 0, hidden: true }])))[0], / Do$/m)
  })

  it('embeds real image operators on both sides, excludes hidden images and keeps a stable PDF', async () => {
    const raw = await imageData(12, 4, 'jpeg', 6)
    const art = sample([element(raw, { rotation: 90, opacity: 0.6 }), qr('https://fictional.invalid/{{state}}')],
      [element(pixel, { fit: 'cover' }), element('placeholder:Logo', { hidden: true })])
    art.backgrounds = { back: { image: { src: pixel, fit: 'contain' } } }
    const [front, back] = await operators(art)
    for (const ops of [front, back]) {
      assert.equal(ops.match(/ Do$/gm)?.length, 2)
      assert.equal(ops.match(/^q$/gm)?.length, ops.match(/^Q$/gm)?.length)
    }
    assert.deepEqual(await render(art), await render(art))
    const [without] = await operators(sample([element(malformedImage, { hidden: true })]))
    assert.doesNotMatch(without, / Do$/m)
  })

  it('uses one budget for all visible images and codes across the complete proof', async () => {
    const images = Array.from({ length: imageLimits.placements }, (_, i) => element(pixel, { id: String(i) }))
    const [front] = await operators(sample(images))
    assert.equal(front.match(/ Do$/gm)?.length, imageLimits.placements)
    await assert.rejects(render(sample(images, [qr('extra')])), ArtworkReview)
    await assert.rejects(render({ ...sample(images), backgrounds: { back: { image: { src: pixel, fit: 'cover' } } } }),
      ArtworkReview)
  })

  it('holds QR failures, partial destinations, blank fields and invisible codes', async () => {
    for (const value of ['', ' ', '{{unknown}}', 'https://fictional.invalid/{{unknown}}',
      'https://fictional.invalid/{{company}}', '{{ bad field }}', '{{toString}}',
      'x'.repeat(3000), 'x'.repeat(5000)]) {
      await assert.rejects(render(sample([], [qr(value)])), ArtworkReview)
    }
    await assert.rejects(render(sample([{ ...qr('test'), foreground: '#FFFFFF' }])), ArtworkReview)
    assert.match((await operators(sample([qr('https://fictional.invalid/{{state}}')])))[0], / Do$/m)
  })
})
