import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { inflateSync } from 'node:zlib'
import { describe, it } from 'mocha'
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream } from 'pdf-lib'
import { renderDesignToPdf } from '@/app/api/design/preview/_render/pdf-renderer'
import { specRectsPx, type MailFormatId } from '@/components/designer/mail-spec'
import { createModuleElement } from '@/components/designer/module-definitions'
import { runPreflight } from '@/components/designer/preflight/preflight-rules'
import { checkTable, gridPath, tableCell, tableShape, tableSize } from '@/components/designer/table-layout'
import { TextReview, textMessages, textWarning } from '@/components/designer/text-review'
import { postcardIssue } from '@/lib/orders/postcard-4x6'
import type { DesignerDocument, TableDesignElement } from '@/types/designer'
import { sample, testContext } from './image-samples'

function table(changes: Partial<TableDesignElement> = {}): TableDesignElement {
  return {
    type: 'table', id: 'table', name: 'Contact', rows: 2, columns: 2, headerRow: true,
    cells: [['Label', 'Value'], ['Name', 'Rin']], x: 120, y: 205, width: 240, height: 120, zIndex: 1, ...changes,
  }
}

function proof(item: TableDesignElement, back = false, id: MailFormatId = 'letter_8_5x11') {
  const doc: DesignerDocument = {
    ...sample(back ? [] : [item], back ? [item] : []), formatId: id,
    orientation: id === 'letter_8_5x11' ? 'portrait' : 'landscape',
  }
  return renderDesignToPdf(doc, testContext, id, doc.orientation, { addCropMarks: false })
}
const issues = (item: TableDesignElement) =>
  runPreflight([item], { activePage: 'front', specRects: specRectsPx('letter_8_5x11', 'portrait') })
const held = (reason: keyof typeof textMessages) => (error: unknown) =>
  error instanceof TextReview && error.reason === reason && textWarning(error.message) === error.message

// Read actual PDF text operators for these standard-font, ASCII fixtures.
async function rows(bytes: Uint8Array, index = 0) {
  const file = await PDFDocument.load(bytes)
  assert.equal(file.getPageCount(), 2)
  const page = file.getPage(index)
  const streams = page.node.Contents()
  assert.ok(streams instanceof PDFArray)
  const stream = streams.lookup(0)
  assert.ok(stream instanceof PDFRawStream)
  let contents = inflateSync(stream.getContents()).toString('latin1')
  const group = contents.match(/\/(\S+) Do/)
  if (group) {
    const symbols = page.node.Resources()!.lookup(PDFName.of('XObject'), PDFDict)
    const form = symbols.lookup(PDFName.of(group[1]))
    assert.ok(form instanceof PDFRawStream)
    const settings = form.dict.lookup(PDFName.of('Group'), PDFDict)
    assert.equal(settings.lookup(PDFName.of('S'), PDFName).toString(), '/Transparency')
    contents = inflateSync(form.getContents()).toString('latin1')
  }
  return [...contents.matchAll(/<([0-9a-f]+)> Tj/ig)].map(m => Buffer.from(m[1], 'hex').toString('ascii'))
}

describe('Proof table layout and field integrity', () => {
  it('rejects inconsistent or missing cells without changing the draft', async () => {
    for (const changes of [
      { rows: 0 }, { columns: -1 }, { rows: 2.5 }, { columns: 3 }, { rows: '2' }, { headerRow: 1 },
      { cells: null }, { cells: [] }, { cells: [[], []] }, { cells: [['Label'], ['Phone', '{{sender_phone}}']] },
      { cells: [['A', 'B'], ['C']] }, { cells: [['A', 'B'], null] }, { cells: [['A', 'B'], ['C', null]] },
      { cells: [['A', 'B'], ['C', {}]] }, { cells: [['A', 'B'], new Array(2)] },
    ]) {
      const input = table(changes as Partial<TableDesignElement>)
      const copy = structuredClone(input)
      assert.ok(!tableShape(input))
      assert.ok(issues(input).some(issue => issue.message === textMessages.table))
      await assert.rejects(proof(input), held('table'))
      assert.deepEqual(input, copy)
    }
    assert.equal(tableSize(1, 1), true)
    assert.equal(tableSize(48, 128), true)
    assert.equal(tableSize(49, 128), false)
    assert.equal(tableSize(129, 1), false)
  })

  it('keeps row-major order, blanks and explicit lines on both sides including rotation', async () => {
    const cells = [['Label', 'Value'], ['', '{{full_name}}\n\nPA']]
    for (const back of [false, true]) for (const rotation of [0, 8, 30, -90]) {
      const item = table({ cells, rotation, opacity: 0.5 })
      const output = await proof(item, back)
      assert.deepEqual(await rows(output, Number(back)), ['Label', 'Value', 'Rin Fiction', 'PA'])
      assert.equal(item.cells[1][1], '{{full_name}}\n\nPA')
      assert.deepEqual(issues(item).map(issue => issue.rule), ['merge-review'])
    }
    assert.deepEqual(await rows(await proof(table({ cells: [['Label', 'Value'], ['Name', '']] }))),
      ['Label', 'Value', 'Name'])
  })

  it('rotates cell positions about the table and draws a single grid path', () => {
    const item = table({ rotation: 90 })
    const head = tableCell(item, 0, 0), body = tableCell(item, 1, 1)
    assert.deepEqual([head.width, head.height, head.fontWeight], [120, 60, 'bold'])
    assert.equal(body.fontWeight, 'normal')
    assert.deepEqual([head.x + 60, head.y + 30, body.x + 60, body.y + 30], [270, 205, 210, 325])
    const frame = checkTable(item)
    assert.ok(Math.abs(frame.x - 180) < 1e-7 && Math.abs(frame.y - 145) < 1e-7)
    assert.equal(tableCell(table({ headerRow: false }), 0, 0).fontWeight, 'normal')
    assert.equal(gridPath(item).split(' M ').length, 3)
  })

  it('requires actual values, printable glyphs and room in the cell after merging', async () => {
    for (const [value, reason] of [
      ['{{missing}}', 'field'], ['{{sender_phone}}', 'field'], ['{{bad-field}}', 'field'],
      ['{{property_address}}', 'property'], ['W'.repeat(46), 'cell'], ['A\nB\nC\nD', 'cell'],
      ['\u{1f333}', 'glyph'],
    ] as const) {
      const item = table({ cells: [['Label', 'Value'], ['Name', value]] })
      await assert.rejects(proof(item), held(reason))
      if (value !== '{{sender_phone}}') assert.ok(issues(item).some(issue => issue.message === textMessages[reason]))
      else assert.ok(issues(item).some(issue => issue.rule === 'merge-review'))
    }
    const template = createModuleElement('table', { x: 100, y: 100 }, 0)
    assert.ok(template.type === 'table')
    await assert.rejects(proof(template), held('field'))
    const filled = { values: { sender_phone: '(555) 010-2011' } }
    const print = (width: number) =>
      renderDesignToPdf(sample([{ ...template, width }]), filled, 'letter_8_5x11', 'portrait', { addCropMarks: false })
    assert.deepEqual(await rows(await print(320)), ['Name', 'Value', 'Phone', '(555) 010-2011'])
    await assert.rejects(print(96), held('cell'))
  })

  it('holds obscured or clipped grids and excludes only truly hidden layers', async () => {
    for (const changes of [
      { x: -1 }, { x: 0, rotation: -20 }, { y: 980, rotation: 10 }, { opacity: 0 }, { opacity: 2 },
      { opacity: null }, { hidden: 'true' }, { hidden: null }, { rotation: NaN }, { width: Infinity },
    ]) {
      const input = table(changes as Partial<TableDesignElement>)
      assert.ok(issues(input).some(issue => issue.message === textMessages.visibility))
      await assert.rejects(proof(input), held('visibility'))
    }
    await assert.rejects(proof(table({ cells: [['', ''], ['', '']], height: 20 })), held('cell'))
    assert.ok((await proof(table({ hidden: true, cells: [] }))).length)
    assert.deepEqual(issues(table({ hidden: true, cells: [] })), [])
  })

  it('checks reserved areas, additional postage and the independent 4 x 6 print restriction', async () => {
    for (const [id, x, y] of [
      ['postcard_4x6', 315, 126], ['postcard_6x9', 560, 328], ['postcard_6x11', 760, 328],
    ] as const) {
      const item = table({ x, y, width: 160, height: id === 'postcard_4x6' ? 54 : 68 })
      const blocked = { ...item, rotation: 25 }
      const check = (el: TableDesignElement) =>
        runPreflight([el], { activePage: 'back', specRects: specRectsPx(id, 'landscape') })
      assert.ok(!check(item).some(issue => issue.rule === 'mailing-area'))
      assert.ok(check(blocked).some(issue => issue.rule === 'mailing-area'))
      await proof(item, true, id)
      await proof(blocked, false, id)
      await assert.rejects(proof(blocked, true, id), held('mailing'))
    }
    const fixed = table({ x: 300, y: 70, width: 120, height: 80 })
    assert.match(postcardIssue(sample([fixed])) ?? '', /static text or simple unrotated shapes/)
    const stamp = createModuleElement('stamp', { x: 340, y: 40 }, 2)
    assert.ok(stamp.type === 'postage')
    const doc = sample([fixed, { ...stamp, x: 340, y: 40 }])
    assert.ok(runPreflight(doc.pages.front, {}).some(issue => issue.rule === 'table-postage'))
    await assert.rejects(renderDesignToPdf(doc, testContext, 'postcard_6x9', 'landscape'), held('mailing'))
  })

  it('holds a later layer covering the final value while allowing a background or a hidden layer', async () => {
    const grid = table()
    const cover = {
      id: 'cover', type: 'graphic' as const, name: 'Rectangle', shape: 'rectangle' as const, fill: '#ffffff',
      x: 240, y: 265, width: 120, height: 60, zIndex: 2,
    }
    const render = (elements: DesignerDocument['pages']['front']) =>
      renderDesignToPdf(sample(elements), testContext, 'letter_8_5x11', 'portrait', { addCropMarks: false })
    for (const elements of [[grid, cover], [cover, grid], [grid, { ...cover, zIndex: 1 }]]) {
      assert.ok(runPreflight(elements, {}).some(issue => issue.rule === 'table-covered'))
      await assert.rejects(render(elements), error => error instanceof TextReview && /cover/i.test(error.message))
    }
    for (const item of [{ ...cover, zIndex: 0 }, { ...cover, hidden: true }, { ...cover, x: 360 }]) {
      assert.ok(!runPreflight([grid, item], {}).some(issue => issue.rule === 'table-covered'))
      assert.deepEqual(await rows(await render([grid, item])), ['Label', 'Value', 'Name', 'Rin'])
    }
  })

  it('edits one cell, protects locked content and restores the original grid after undo', function () {
    this.timeout(60000)
    const result = execFileSync(process.execPath, [
      '-r', './tests/setup/register.js', 'tests/designer/table-editor.fixture.ts',
    ], { stdio: 'pipe', encoding: 'utf8', timeout: 50000, windowsHide: true })
    assert.match(result, /Verified table editing and recovery/)
  })
})
