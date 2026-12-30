import { describe, it } from 'mocha'
import { strict as assert } from 'assert'
import { decodePDFRawStream, PDFArray, PDFDocument, type PDFPage, PDFRawStream } from 'pdf-lib'
import { hexToRgb01 } from '../../app/api/design/preview/_render/colors'
import { renderDesignToPdf, renderDesignPreview } from '../../app/api/design/preview/_render/pdf-renderer'
import { pdfAngleFromCss, rotateAbout } from '../../app/api/design/preview/_render/transform'
import { buildTokenContext } from '../../components/designer/tokens/recipient-map'
import type { DesignerDocument } from '../../types/designer'

function pageOperators(page: PDFPage) {
  const streams = page.node.Contents()
  assert.ok(streams instanceof PDFArray)
  return Array.from({ length: streams.size() }, (_, i) =>
    new TextDecoder().decode(decodePDFRawStream(streams.lookup(i, PDFRawStream)).decode())
  ).join('\n')
}

// Read stroked segments from the saved PDF. Page boxes alone cannot prove where the marks print.
function strokes(operators: string) {
  return Array.from(operators.matchAll(/^([\d.]+) ([\d.]+) m\n([\d.]+) ([\d.]+) l\nS$/gm),
    match => match.slice(1).map(n => Number(Number(n).toFixed(2))))
}

describe('pdf transform helpers', () => {
  it('pdfAngleFromCss negates CSS (clockwise, y-down) into pdf-lib (CCW, y-up)', () => {
    assert.equal(pdfAngleFromCss(undefined), 0)
    assert.equal(pdfAngleFromCss(0), 0)
    assert.equal(pdfAngleFromCss(30), -30)
    assert.equal(pdfAngleFromCss(-90), 90)
  })

  it('rotateAbout is identity at 0deg (unrotated path untouched)', () => {
    assert.deepEqual(rotateAbout({ x: 7, y: 3 }, { x: 1, y: 1 }, 0), { x: 7, y: 3 })
  })

  it('rotateAbout spins a point 90deg CCW about the origin', () => {
    const p = rotateAbout({ x: 1, y: 0 }, { x: 0, y: 0 }, 90)
    assert.ok(Math.abs(p.x - 0) < 1e-9 && Math.abs(p.y - 1) < 1e-9)
  })

  it('rotateAbout pivots about a non-origin center', () => {
    // (2,1) about (1,1) by 90deg CCW => (1,2)
    const p = rotateAbout({ x: 2, y: 1 }, { x: 1, y: 1 }, 90)
    assert.ok(Math.abs(p.x - 1) < 1e-9 && Math.abs(p.y - 2) < 1e-9)
  })

  it('rotateAbout leaves the center fixed at any angle', () => {
    const c = { x: 4, y: 9 }
    const p = rotateAbout({ ...c }, c, 137)
    assert.ok(Math.abs(p.x - c.x) < 1e-9 && Math.abs(p.y - c.y) < 1e-9)
  })
})

describe('hexToRgb01', () => {
  it('parses #rrggbb to 0..1 channels', () => {
    assert.deepEqual(hexToRgb01('#ffffff'), { r: 1, g: 1, b: 1 })
    assert.deepEqual(hexToRgb01('#000000'), { r: 0, g: 0, b: 0 })
    const y = hexToRgb01('#facc15')
    assert.ok(Math.abs(y.r - 250 / 255) < 1e-6 && Math.abs(y.g - 204 / 255) < 1e-6)
  })
  it('supports #rgb shorthand and falls back to black on garbage', () => {
    assert.deepEqual(hexToRgb01('#fff'), { r: 1, g: 1, b: 1 })
    assert.deepEqual(hexToRgb01('nope'), { r: 0, g: 0, b: 0 })
  })
})

describe('renderDesignToPdf', () => {
  const png =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADUlEQVR4nGPQ8En7DwADVAHabOS0XQAAAABJRU5ErkJggg=='
  const doc: DesignerDocument = {
    templateId: 't',
    templateName: 'T',
    orientation: 'portrait',
    formatId: 'postcard_4x6',
    pages: {
      front: [
        { id: 'h', name: 'h', type: 'text', x: 50, y: 50, width: 200, height: 40, zIndex: 1, content: 'Hi {{first_name}}', fontSize: 18, fontWeight: 'bold' },
        { id: 'g', name: 'g', type: 'graphic', x: 10, y: 10, width: 80, height: 30, zIndex: 0, shape: 'rectangle', fill: '#facc15' },
      ],
      back: [
        { id: 'b', name: 'b', type: 'text', x: 20, y: 20, width: 200, height: 30, zIndex: 1, content: 'Back', fontSize: 14, fontWeight: 'normal' },
      ],
    },
    backgrounds: { front: { color: '#112233' } },
    updatedAt: 'now',
  }
  const ctx = buildTokenContext(
    { id: 'r', firstName: 'Jane', lastName: 'Doe', addressLine1: '', addressLine2: '', city: '', state: 'PA', zipCode: '', company: '', email: '', phone: '' },
    {},
  )

  it('reports the actual sheet size in inches for every marked and unmarked preview', async () => {
    for (const [formatId, w, h] of [
      ['postcard_4x6', 4.25, 6.25],
      ['postcard_6x9', 6.25, 9.25],
      ['postcard_6x11', 6.25, 11.25],
      ['letter_8_5x11', 8.75, 11.25],
    ] as const) {
      for (const orientation of ['portrait', 'landscape'] as const) {
        for (const addCropMarks of [true, false]) {
          const preview = await renderDesignPreview(doc, ctx, formatId, orientation, { addCropMarks })
          const landscape = orientation === 'landscape'
          const expected = formatId === 'postcard_4x6' && landscape && addCropMarks
            ? [7, 5] : landscape ? [h, w] : [w, h]
          assert.deepEqual([preview.widthIn, preview.heightIn], expected)
          const pdf = await PDFDocument.load(preview.bytes)
          assert.equal(preview.pageCount, pdf.getPageCount())
          for (const page of pdf.getPages()) {
            const { width, height } = page.getMediaBox()
            assert.deepEqual([width / 72, height / 72], expected)
          }
        }
      }
    }
  })

  it('produces a valid 2-page PDF sized to trim+bleed at 72pt/in', async () => {
    const bytes = await renderDesignToPdf(doc, ctx, 'postcard_4x6', 'portrait', { addCropMarks: true })
    assert.ok(bytes instanceof Uint8Array && bytes.length > 100)
    assert.equal(new TextDecoder().decode(bytes.slice(0, 5)), '%PDF-')
    const pdf = await PDFDocument.load(bytes)
    assert.equal(pdf.getPageCount(), 2)
    const { width, height } = pdf.getPage(0).getSize()
    // 4x6 trim + 0.125" bleed each side => 4.25 x 6.25 in => *72pt
    assert.ok(Math.abs(width - 4.25 * 72) < 0.5)
    assert.ok(Math.abs(height - 6.25 * 72) < 0.5)
    assert.equal(strokes(pageOperators(pdf.getPage(0))).length, 8)
  })

  it('places all eight marks outside the bleed on each 4 x 6 landscape face', async () => {
    const art: DesignerDocument = {
      ...doc, orientation: 'landscape',
      backgrounds: { ...doc.backgrounds, back: { image: { src: png, fit: 'cover' } } },
    }
    const bytes = await renderDesignToPdf(art, ctx, 'postcard_4x6', 'landscape')
    assert.deepEqual(bytes, await renderDesignToPdf(art, ctx, 'postcard_4x6', 'landscape', { addCropMarks: true }))
    const pdf = await PDFDocument.load(bytes)
    assert.equal(pdf.getPageCount(), 2)
    for (const page of pdf.getPages()) {
      assert.deepEqual(page.getMediaBox(), { x: 0, y: 0, width: 504, height: 360 })
      assert.deepEqual(page.getTrimBox(), { x: 36, y: 36, width: 432, height: 288 })
      assert.deepEqual(page.getBleedBox(), { x: 27, y: 27, width: 450, height: 306 })
      const ops = pageOperators(page)
      assert.ok(ops.startsWith('q\n27 27 450 306 re\nW\nn\n'))
      // Restore the graphics state before the first mark so the bleed clip cannot hide it.
      const artwork = ops.slice(0, ops.indexOf('27 36 m'))
      assert.equal(artwork.match(/^q$/gm)?.length, (artwork.match(/^Q$/gm)?.length ?? 0) + 1)
      assert.deepEqual(strokes(ops), [
        [27, 36, 12.83, 36], [36, 27, 36, 12.83],
        [477, 36, 491.17, 36], [468, 27, 468, 12.83],
        [27, 324, 12.83, 324], [36, 333, 36, 347.17],
        [477, 324, 491.17, 324], [468, 333, 468, 347.17],
      ])
      assert.ok(ops.includes('1 0 0 1 27 27 cm'))
    }
    const front = pageOperators(pdf.getPage(0))
    assert.ok(front.includes('0 306 l\n450 306 l\n450 0 l'))
    assert.ok(front.includes('1 0 0 1 43.2 295.2 cm')) // The graphic stays relative to trim.
    assert.ok(pageOperators(pdf.getPage(1)).includes('450 0 0 306 0 0 cm'))
  })

  it('keeps the original bleed-sized sheet without marks when marks are disabled', async () => {
    const bytes = await renderDesignToPdf(doc, ctx, 'postcard_4x6', 'landscape', { addCropMarks: false })
    const pdf = await PDFDocument.load(bytes)
    assert.equal(pdf.getPageCount(), 2)
    for (const page of pdf.getPages()) {
      assert.deepEqual(page.getTrimBox(), { x: 9, y: 9, width: 432, height: 288 })
      assert.deepEqual(page.getBleedBox(), { x: 0, y: 0, width: 450, height: 306 })
      assert.deepEqual(page.getMediaBox(), page.getBleedBox())
      assert.deepEqual(strokes(pageOperators(page)), [])
    }
  })

  it('embeds a data-URL image and a QR element without throwing', async () => {
    const withMedia: DesignerDocument = {
      ...doc,
      pages: {
        front: [
          { id: 'img', name: 'img', type: 'image', x: 5, y: 5, width: 60, height: 60, zIndex: 1, src: png, fit: 'cover' },
          { id: 'qr', name: 'qr', type: 'qr', x: 80, y: 5, width: 50, height: 50, zIndex: 2, value: 'https://x/{{state}}', foreground: '#000000', background: '#ffffff' },
        ],
        back: [],
      },
    }
    const bytes = await renderDesignToPdf(withMedia, ctx, 'postcard_6x9', 'landscape')
    const pdf = await PDFDocument.load(bytes)
    assert.equal(pdf.getPageCount(), 2)
    assert.deepEqual(pdf.getPage(0).getSize(), { width: 666, height: 450 })
    assert.equal(strokes(pageOperators(pdf.getPage(0))).length, 8)
  })

  it('renders rotated + semi-opaque elements of every type without throwing', async () => {
    const rotated: DesignerDocument = {
      ...doc,
      pages: {
        front: [
          { id: 't', name: 't', type: 'text', x: 40, y: 40, width: 180, height: 40, zIndex: 1, rotation: 30, opacity: 0.5, content: 'Tilt {{first_name}}', fontSize: 16, fontWeight: 'bold' },
          { id: 'g', name: 'g', type: 'graphic', x: 10, y: 10, width: 80, height: 30, zIndex: 0, rotation: 45, opacity: 0.4, shape: 'rectangle', fill: '#facc15', strokeWidth: 2, stroke: '#000000' },
          { id: 'c', name: 'c', type: 'graphic', x: 100, y: 100, width: 60, height: 40, zIndex: 2, rotation: 20, shape: 'circle', fill: '#3366ff' },
          { id: 'l', name: 'l', type: 'graphic', x: 10, y: 150, width: 120, height: 10, zIndex: 3, rotation: 15, shape: 'line', fill: '#ff0000', strokeWidth: 3 },
          { id: 'img', name: 'img', type: 'image', x: 5, y: 5, width: 60, height: 60, zIndex: 4, rotation: 90, opacity: 0.8, src: png, fit: 'cover' },
          { id: 'qr', name: 'qr', type: 'qr', x: 120, y: 5, width: 50, height: 50, zIndex: 5, rotation: 12, value: 'https://x/{{state}}', foreground: '#000000', background: '#ffffff' },
          { id: 'tbl', name: 'tbl', type: 'table', x: 10, y: 200, width: 160, height: 60, zIndex: 6, rotation: 8, opacity: 0.9, rows: 2, columns: 2, cells: [['A', 'B'], ['C', 'D']], headerRow: true },
        ],
        back: [],
      },
    }
    const bytes = await renderDesignToPdf(rotated, ctx, 'postcard_4x6', 'portrait')
    assert.ok(bytes instanceof Uint8Array && bytes.length > 100)
    const pdf = await PDFDocument.load(bytes)
    assert.equal(pdf.getPageCount(), 2)
  })
})
