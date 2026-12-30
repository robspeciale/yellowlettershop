// Sample local PDF viewer substitutions for all supported standard faces.
// No source files, downloaded fonts, user data or output files.
import { strict as assert } from 'node:assert'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { PDFDocument } from 'pdf-lib'
import sharp from 'sharp'

const require = createRequire(import.meta.url)
require('../setup/register.js')
const { glyphBounds } = require('@/components/designer/text-bounds')
const { Encodings, FontNames } = require('@pdf-lib/standard-fonts')
const chars = Encodings.WinAnsi.supportedCodePoints.map(cp => String.fromCodePoint(cp))
const size = 250, width = 400, height = 350, left = 65, baseline = 260, columns = 16
const rows = Math.ceil(chars.length / columns)
const origin = i => ({ x: i % columns * width + left, y: Math.floor(i / columns) * height + baseline })
const unit = 1000 / size
let tested = 0
for (const name of Object.values(FontNames).filter(face => /^(Courier|Helvetica|Times)/.test(face))) {
  const pdf = await PDFDocument.create()
  const font = await pdf.embedFont(name)
  const page = pdf.addPage([columns * width, rows * height])
  const bounds = chars.map((ch, index) => {
    const { x, y } = origin(index)
    page.drawText(ch, { x, y: page.getHeight() - y, font, size })
    return { ch, l: 0, r: 0, top: 0, bottom: 0, advance: font.widthOfTextAtSize(ch, size) }
  })
  const out = spawnSync('pdftoppm', ['-singlefile', '-r', '72', '-png', '-'], {
    input: await pdf.save(), timeout: 40000, maxBuffer: 8 * 1024 * 1024, windowsHide: true,
  })
  if (out.error) throw out.error
  assert.equal(out.status, 0)
  const { data, info } = await sharp(out.stdout).greyscale().raw().toBuffer({ resolveWithObject: true })
  assert.equal(info.width, width * columns)
  assert.equal(info.height, height * rows)
  for (let i = 0; i < data.length; i++) {
    if (data[i] >= 240) continue
    const x = i % info.width, y = Math.floor(i / info.width)
    const index = Math.floor(y / height) * columns + Math.floor(x / width)
    const entry = bounds[index]
    const px = x % width - left, py = y % height - baseline
    entry.l = Math.max(entry.l, -px * unit)
    entry.r = Math.max(entry.r, Math.ceil((px + 1 - entry.advance) * unit))
    entry.top = Math.max(entry.top, -py * unit)
    entry.bottom = Math.max(entry.bottom, (py + 1) * unit)
  }
  for (const b of bounds) {
    if (!b.ch.trim()) continue
    assert.ok(b.top + b.bottom > 0)
    const { left, right, top, bottom } = glyphBounds(name, b.ch)
    const code = b.ch.codePointAt(0)
    assert.ok(b.l <= left && b.r <= right && b.top <= top && b.bottom <= bottom,
      'Recheck glyph bounds for ' + name + ' U+' + code.toString(16))
    tested++
  }
}
console.log('Measured', tested, 'visible glyphs')
