// Exercise local test artwork only. No files, accounts or arbitrary proof uploads as inputs.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { createCanvas, ImageData } from '@napi-rs/canvas'
import { decodeProofPages } from '../../scripts/redstone-proof-pages.mjs'

const require = createRequire(import.meta.url)
require('../setup/register.js')
const { checkLetterArt } = require('./check-letter-art')
const { variants, fields, mockWindow, checkWindow } = require('./check-letter')

// The reference is typeset independently. An overlay can leave extracted text intact.
async function referenceWindow() {
  const pdf = await PDFDocument.create()
  const page = pdf.addPage([612,792])
  const regular = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  for (const { value, x, y, size } of fields) {
    page.drawText(value, { x, y, size, font:size === 16 ? bold : regular, color:rgb(0.07,0.16,0.23) })
  }
  const [reference] = await decodeProofPages(await pdf.save())
  return reference
}

// Four contiguous strips cover the entire aperture. PDF points use a bottom-left origin.
// The offline decoder renders two pixels per point from the top left.
function strip(page, index) {
  const { x, y, width, height } = mockWindow
  const edges = [y + height,154,132,105,y]
  const rows = []
  for (let row = page.height - 2 * edges[index]; row < page.height - 2 * edges[index+1]; row++) {
    const start = 4 * (row * page.width + 2 * x)
    rows.push(page.pixels.subarray(start, start + width * 8))
  }
  return Buffer.concat(rows)
}

function checkSheet(page) {
  assert.deepEqual([page.width,page.height], [1224,1584])
  const labels = page.text.map(line => line.value)
  for (const label of ['SAMPLE','NON-NEGOTIABLE','SAMPLE CHECK','VOID','VOID - NON-NEGOTIABLE']) {
    assert.ok(labels.includes(label), 'Missing sample marking')
  }
  // Check that the rendered separation guide spans the sheet with gaps, above the bottom panel.
  const row = page.height - 2 * 250
  const ink = Array.from({length:page.width}, (_, x) => page.pixels[4 * (row * page.width + x)] < 128)
  for (const band of [ink.slice(0,100), ink.slice(550,650), ink.slice(-100)]) {
    assert.ok(band.includes(true) && band.includes(false), 'Missing dashed perforation guide')
  }
}

export async function buildCheckLetterExamples() {
  const reference = await referenceWindow()
  const expected = fields.map((_, i) => strip(reference,i))
  const examples = []
  for (const variant of variants) {
    const pages = await decodeProofPages(await checkLetterArt(variant))
    assert.equal(pages.length,1)
    const [page] = pages
    checkSheet(page)
    for (const field of fields) {
      assert.equal(page.text.filter(run => run.value === field.value).length,1)
    }
    const review = checkWindow(page.text, i => expected[i].equals(strip(page,i)))
    const issues = review.lines.map(line => line.issue)
    assert.equal(review.passed,variant === 'aligned')
    assert.deepEqual(issues, variant === 'shifted' ? Array(4).fill('Misaligned') :
      ['', '', variant === 'obscured' ? 'Obscured or changed' : '', ''])
    const canvas = createCanvas(page.width,page.height)
    const context = canvas.getContext('2d')
    context.putImageData(new ImageData(new Uint8ClampedArray(page.pixels),page.width,page.height),0,0)
    examples.push({ variant, review, image:canvas.toDataURL('image/png') })
  }
  return examples
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  for (const { variant, review } of await buildCheckLetterExamples()) {
    console.log(variant, review.passed ? 'Local match' : 'Review failed', review.lines.map(line => line.issue || 'visible'))
  }
}
