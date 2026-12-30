// Opt-in with Node 22.13+ from the repository root.
// node tests/fulfillment/personalized-pages.mjs
// Exercise only the in-memory fictional runs. No file or URL input.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mock } from 'node:test'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { decodeProofPages } from '../../scripts/redstone-proof-pages.mjs'

const require = createRequire(import.meta.url)
require('../setup/register.js')
require('tsconfig-paths').register({
  baseUrl: process.cwd(),
  paths: { '@/*': ['./*'], 'server-only': ['node_modules/next/dist/compiled/server-only/empty.js'] },
})

// Match a whole personalized line, not just a name or ZIP elsewhere on the sheet.
// PDF.js baselines are in points from the bottom. The raster is 144 dpi from the top.
function visibleLine(page, prefix, expected) {
  const lines = page.text.filter(line => line.value.startsWith(prefix))
  assert.equal(lines.length, 1, 'Missing or repeated personalized line')
  const { value, x, y, width, height } = lines[0]
  assert.equal(value, expected, 'Personalized content mismatch')
  const left = Math.floor(x * 2)
  const right = Math.ceil((x + width) * 2)
  const top = page.height - Math.ceil((y + height) * 2)
  const bottom = page.height - Math.floor(y * 2)
  assert.ok(left >= 0 && right <= page.width && top >= 0 && bottom <= page.height,
    'Personalized line outside sheet')
  // Sample the entire width so a visible greeting cannot hide a covered name.
  // The card has light lettering on dark green. Letters have dark ink on white.
  for (let band = 0; band < 3; band++) {
    const start = left + Math.floor((right - left) * band / 3)
    const end = left + Math.floor((right - left) * (band + 1) / 3)
    let darkest = 255, lightest = 0
    for (let row = top; row < bottom; row++) {
      for (let col = start; col < end; col++) {
        const offset = 4 * (row * page.width + col)
        const level = (page.pixels[offset] + page.pixels[offset + 1] + page.pixels[offset + 2]) / 3
        darkest = Math.min(darkest, level)
        lightest = Math.max(lightest, level)
      }
    }
    assert.ok(lightest - darkest > 80, 'Personalized line has missing or obscured ink')
  }
}

function addressLines(row) {
  return [
    [row.first_name, row.last_name].filter(Boolean).join(' '),
    row.company,
    [row.address_line_1, row.address_line_2].filter(Boolean).join(' '),
    row.city + ' ' + row.state + ' ' + row.zip_code,
  ].filter(Boolean)
}

// Typeset the expected address from source columns without the application's
// token engine or address formatter. These are simulated placement coordinates.
async function verifyAddress(sheet, row, letter) {
  const [width, height, x] = letter ? [450, 306, 88] : [504, 360, 210]
  assert.deepEqual([sheet.width, sheet.height], [width * 2, height * 2])
  const left = letter ? 84 : 180
  const right = letter ? width - 18 : width - 36
  const lines = addressLines(row)
  const delivery = sheet.text.filter(run => run.x >= left && run.y >= 36 && run.y < 180)
  assert.deepEqual(delivery.map(run => run.value), lines, 'Recipient address mismatch')
  const reference = await PDFDocument.create()
  const page = reference.addPage([width, height])
  const font = await reference.embedFont(StandardFonts.Helvetica)
  for (const [i, value] of lines.entries()) {
    const y = 145 - i * 17
    assert.ok(delivery[i].x === x && delivery[i].y === y && x + delivery[i].width <= right,
      'Recipient address out of position')
    page.drawText(value, { x, y, size: 12, font })
  }
  // A white overlay can preserve every text run. Compare the rendered pixels too.
  const [expected] = await decodeProofPages(await reference.save())
  for (let y = sheet.height - 2 * 160; y < sheet.height - 2 * 85; y++) {
    const start = 4 * (y * sheet.width + left * 2)
    const end = start + 8 * (right - left)
    assert.ok(Buffer.from(sheet.pixels.subarray(start, end)).equals(expected.pixels.subarray(start, end)),
      'Delivery block obscured or changed')
  }
}

async function coverAddress(pdf, letter) {
  const doc = await PDFDocument.load(pdf)
  doc.getPage(letter ? 0 : 1).drawRectangle({
    x: letter ? 88 : 210, y: 144, width: 40, height: 12, color: rgb(1, 1, 1),
  })
  return (await decodeProofPages(await doc.save()))[letter ? 0 : 1]
}

async function verifyRun(fictionalRun, kind) {
  const { output, rows } = await fictionalRun(kind)
  const letter = kind === 'letter'
  assert.ok(rows.length >= 2)
  assert.equal(output.pieces.length, rows.length)
  const refs = new Set()
  let pages = 0
  for (const [index, row] of rows.entries()) {
    const piece = output.pieces[index]
    assert.equal(piece.rowNumber, index + 1)
    assert.ok(piece.ref && !refs.has(piece.ref), 'Duplicate or missing piece reference')
    refs.add(piece.ref)
    const content = await decodeProofPages(piece.pdf)
    assert.equal(content.length, 2)
    const [front, back] = content
    if (!letter) assert.equal(piece.envelope, undefined, 'Unexpected postcard enclosure')
    const envelope = letter ? await decodeProofPages(piece.envelope) : []
    assert.equal(envelope.length, letter ? 1 : 0)
    for (const sheet of [...content, ...envelope]) {
      assert.ok(!sheet.text.some(run => /[{}]/.test(run.value)), 'Unresolved personalized field')
      pages++
    }
    const fullName = [row.first_name, row.last_name].filter(Boolean).join(' ')
    if (letter) {
      visibleLine(front, 'Dear ', 'Dear ' + row.first_name + ',')
      visibleLine(front, 'I am interested ', 'I am interested in your property at ' + row.address_line_1 + '.')
      visibleLine(back, 'For ', 'For ' + fullName)
    } else {
      visibleLine(front, 'Hello ', 'Hello ' + fullName)
      visibleLine(back, 'Your ZIP is ', 'Your ZIP is ' + row.zip_code)
    }
    const delivery = letter ? envelope[0] : back
    await verifyAddress(delivery, row, letter)
    if (index === 0) {
      const other = rows.find(candidate => addressLines(candidate).join('\n') !== addressLines(row).join('\n'))
      assert.ok(other, 'Expected a distinct fictional address')
      await assert.rejects(verifyAddress(delivery, other, letter), /Recipient address mismatch/)
      const covered = await coverAddress(letter ? piece.envelope : piece.pdf, letter)
      await assert.rejects(verifyAddress(covered, row, letter), /Delivery block obscured or changed/)
    }
  }
  console.log(kind, rows.length, 'pieces and', pages, 'pages verified. Wrong and obscured addresses rejected.')
}

const network = mock.method(globalThis, 'fetch', async () => { throw Error('Offline check only') })
try {
  const { fictionalRun } = require('./personalized-fixture')
  for (const kind of ['letter', 'postcard']) await verifyRun(fictionalRun, kind)
  assert.equal(network.mock.callCount(), 0)
} finally {
  network.mock.restore()
}
