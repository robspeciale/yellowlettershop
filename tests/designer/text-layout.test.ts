import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { describe, it } from 'mocha'
import { FontNames } from '@pdf-lib/standard-fonts'
import { PDFDocument, StandardFonts } from 'pdf-lib'
import { renderDesignToPdf } from '@/app/api/design/preview/_render/pdf-renderer'
import { specRectsPx } from '@/components/designer/mail-spec'
import { runPreflight } from '@/components/designer/preflight/preflight-rules'
import { layoutText, mergeProofText } from '@/components/designer/text-layout'
import { TextReview, textMessages, textWarning } from '@/components/designer/text-review'
import { buildTokenContext } from '@/components/designer/tokens/recipient-map'
import { resolveProofInputs } from '@/lib/orders/proof-inputs'
import { MERGE_FIELDS } from '@/components/designer/merge-fields'
import type { DesignerDocument, TextDesignElement } from '@/types/designer'
import { sampleArtwork } from '../orders/postcard-sample'
import { sample, testContext } from './image-samples'

function message(edits?: Partial<TextDesignElement>): TextDesignElement {
  return {
    type: 'text', id: 'message', name: 'Message', content: 'Hello', fontSize: 20, fontWeight: 'normal',
    x: 90, y: 100, height: 110, width: 300, zIndex: 0, ...edits,
  }
}
const held = (reason: keyof typeof textMessages) =>
  (error: unknown) => error instanceof TextReview && error.message === textMessages[reason]
const issues = (item: TextDesignElement) =>
  runPreflight([item], { activePage: 'front', specRects: specRectsPx('letter_8_5x11', 'portrait') })
function render(item: TextDesignElement, back = false) {
  const doc: DesignerDocument = {
    ...sample(back ? [] : [item], back ? [item] : []), formatId: 'postcard_6x9', orientation: 'landscape',
  }
  return renderDesignToPdf(doc, testContext, doc.formatId!, doc.orientation)
}

describe('Proof copy after personalization', () => {
  it('positions each unkerned line with the advance actually used by the PDF', async () => {
    const pdf = await PDFDocument.create()
    const face = await pdf.embedFont(StandardFonts.Helvetica)
    const expected = [...'AV'].reduce((sum, char) => sum + face.widthOfTextAtSize(char, 20), 0)
    for (const textAlign of ['left', 'center', 'right'] as const) {
      const { lines } = layoutText(message({ textAlign }), 'AV\r\n\r\nName')
      assert.deepEqual(lines.map(line => line.copy), ['AV', '', 'Name'])
      assert.equal(lines[0].width, expected)
      for (const line of lines) {
        assert.equal(line.x, textAlign === 'left' ? 4 : textAlign === 'right' ? 296 - line.width : (300 - line.width) / 2)
      }
      assert.equal(lines[2].baseline - lines[0].baseline, 48)
      assert.ok(lines[0].baseline >= 20 && lines[2].baseline + 5 <= 110)
    }
  })

  it('fits exactly, wraps whole words and holds any excess without truncation or shrinkage', () => {
    const box = message({ fontFamily: 'courier', width: 68, height: 58 })
    const exact = layoutText(box, '12345 54321')
    assert.deepEqual(exact.lines.map(line => line.copy), ['12345', '54321'])
    assert.equal(exact.lines[0].width, 60)
    assert.throws(() => layoutText({ ...box, width: 67.99 }, '12345'), held('fit'))
    assert.throws(() => layoutText(box, '12345 54321 1'), held('fit'))
    assert.throws(() => layoutText(box, '123456'), held('fit'))
    assert.equal(layoutText(message(), 'Dear  friend ').lines[0].copy, 'Dear  friend ')
    assert.throws(() => layoutText(message(), 'a'.repeat(100001)), held('fit'))
    const exactHeight = 8 + 20 * (718 + 207) / 1000
    assert.equal(layoutText(message({ height: exactHeight }), 'gy').lines.length, 1)
    assert.throws(() => layoutText(message({ height: exactHeight - 0.001 }), 'gy'), held('fit'))
  })

  it('uses the requested regular, bold, italic and combined font faces', async () => {
    const seen = new Set()
    for (const family of ['arial', 'courier', 'times']) {
      for (const weight of [400, 700]) for (const style of ['normal', 'italic'] as const) {
        const item = message({ fontFamily: family, fontStyle: style, fontWeight: weight, content: 'Chloé' })
        const { face } = layoutText(item, item.content)
        assert.ok(Object.values(FontNames).includes(face))
        seen.add(face)
        const pdf = await PDFDocument.load(await render(item))
        assert.equal(pdf.getPageCount(), 2)
      }
    }
    assert.equal(seen.size, 12)
    assert.equal(layoutText(message({ fontFamily: 'Times New Roman' }), 'Hi').face, FontNames.TimesRoman)
  })

  it('holds unknown, blank, malformed, nested or inherited values with useful safe instructions', () => {
    for (const name of ['constructor', 'toString', '__proto__', 'company', 'sender_company', 'unknown']) {
      assert.throws(() => mergeProofText('Letter for {{' + name + '}} today', testContext), held('field'))
    }
    for (const value of [' ', 'First\nNext', '{{sender_first}}', '{Name}']) {
      assert.throws(() => mergeProofText('Hello {{first_name}}', { values: { first_name: value } }), held('field'))
    }
    for (const text of ['Hello {{first name}}', 'Hello {{first_name}', 'Hello {{}}', 'Hello {{{first_name}}}']) {
      assert.throws(() => mergeProofText(text, testContext), held('field'))
    }
    assert.equal(mergeProofText('Hi {{ full_name }}', testContext), 'Hi Rin Fiction')
    assert.equal(textWarning('Fictional private detail'), undefined)
    assert.equal(textWarning(textMessages.fit), textMessages.fit)
  })

  it('preserves a mailing ZIP and never prints the mailing street as the property street', () => {
    const record = { address_line_1: '11 Mailing Example', property_address: '99 Other Example', zip_code: '02108-0123' }
    const inputs = resolveProofInputs({ design: { designJson: sample() }, listData: { manualRecords: [record] } })
    const ctx = buildTokenContext(inputs.recipient, inputs.sender)
    assert.equal(mergeProofText('{{mailing_address}} {{zip_code}}', ctx), '11 Mailing Example 02108-0123')
    assert.equal(ctx.values.property_address, undefined)
    assert.equal(MERGE_FIELDS.some(field => field.key === 'property_address'), false)
    assert.throws(() => mergeProofText('{{property_address}}', ctx), held('property'))
    assert.ok(issues(message({ content: '{{property_address}}' })).some(issue => issue.rule === 'text-property'))
  })

  it('rechecks real copy after substitution on both sides and keeps literal tokens editable', async () => {
    const item = message({ content: 'Hello {{first_name}}', fontSize: 16, width: 100, height: 30 })
    assert.deepEqual(issues(item).map(i => i.rule), ['merge-review'])
    assert.ok(await render(item))
    for (const back of [false, true]) {
      await assert.rejects(render({ ...item, content: 'Hello {{full_name}}' }, back), held('fit'))
      await assert.rejects(render({ ...item, content: 'Hi {{company}}' }, back), held('field'))
      assert.ok(await render({ ...item, content: '{{company}}', hidden: true }, back))
      assert.ok(await render({ ...item, content: 'Static' }, back))
    }
  })

  it('matches preflight holds for overflow, rotation past trim, invisible and unsupported text', async () => {
    const samples: Array<[keyof typeof textMessages, Partial<TextDesignElement>]> = [
      ['fit', { width: 9 }], ['fit', { height: 12 }], ['fit', { lineHeight: 0 }],
      ['fit', { fontSize: NaN }], ['fit', { rotation: NaN }], ['fit', { x: NaN }],
      ['visibility', { x: 0, y: 1, rotation: 45 }], ['visibility', { opacity: 0 }],
      ['visibility', { color: 'no-color' }], ['visibility', { opacity: 1.2 }],
      ['font', { fontFamily: 'handwriting' }], ['font', { fontFamily: 'georgia' }],
      ['font', { fontWeight: 600 }], ['font', { textDecoration: 'underline' }], ['font', { letterSpacing: 2 }],
      ['glyph', { content: 'Hello \u{1f33b}' }], ['glyph', { content: 'Unsupported\tgap' }],
    ]
    for (const [key, update] of samples) {
      const item = message(update)
      assert.ok(issues(item).some(issue => issue.message === textMessages[key]), key + ' ' + Object.keys(update))
      await assert.rejects(render(item), held(key))
    }
  })

  it('measures overhanging characters before accepting large or italic copy', async () => {
    const large = { fontSize: 280, width: 550, height: 350, x: 0, y: 40 }
    for (const layer of [
      message({ ...large, content: 'j' }), message({ ...large, content: 'f', textAlign: 'right' }),
      message({ ...large, content: 'f', fontStyle: 'italic', fontFamily: 'times', textAlign: 'right' }),
    ]) {
      assert.throws(() => layoutText(layer, layer.content), held('fit'))
      await assert.rejects(render(layer), held('fit'))
      assert.ok(await render({ ...layer, textAlign: 'center' }))
    }
  })

  it('keeps rotated text away from a reserved address even when its original box is clear', async () => {
    const item = message({ x: 550, y: 300, width: 220, height: 42, rotation: 90, textAlign: 'right', content: 'Label' })
    for (const format of ['postcard_6x9', 'postcard_6x11'] as const) {
      const rules = specRectsPx(format, 'landscape')
      const back = { specRects: rules, activePage: 'back' } as const
      const rotated = { ...item, x: item.x + rules.trim.w - 900 }
      const clean = { ...rotated, rotation: 0 }
      assert.ok(runPreflight([rotated], back).some(issue => issue.rule === 'mailing-area'))
      assert.deepEqual(runPreflight([clean], back), [])
      await assert.rejects(renderDesignToPdf(sample([], [rotated]), testContext, format, 'landscape'), held('mailing'))
      assert.ok(await renderDesignToPdf(sample([], [clean]), testContext, format, 'landscape'))
      assert.ok(await renderDesignToPdf(sample([rotated]), testContext, format, 'landscape'))
    }
  })

  it('preserves the exact marked and unmarked 4 x 6 controls', async () => {
    for (const [addCropMarks, sha256] of [
      [true, '04930f68900364b5d3aa13e88b4e01ca51f05210f0d6cae5943c864a5717c519'],
      [false, 'b40418fc724fb5c7b4abb1eec95c771f067f9defebff45f9ad0bafc3d32e4f9f'],
    ] as const) {
      const pdf = await renderDesignToPdf(sampleArtwork(), testContext, 'postcard_4x6', 'landscape', { addCropMarks })
      assert.equal(createHash('sha256').update(pdf).digest('hex'), sha256)
    }
  })

  it('shows the same static line measurements and preserves explicit lines while editing', function () {
    this.timeout(60000)
    const output = execFileSync(process.execPath, [
      '-r', './tests/setup/register.js', 'tests/designer/text-editor.fixture.ts',
    ], { timeout: 50000, stdio: 'pipe', encoding: 'utf8', windowsHide: true })
    assert.match(output, /Verified text layout and editing/)
  })
})
