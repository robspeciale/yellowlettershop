// Local only. No input files, user PDFs, browser, storage or network.
import { strict as assert } from 'node:assert'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { PDFDocument, PDFName } from 'pdf-lib'
import sharp from 'sharp'

const require = createRequire(import.meta.url)
require('../setup/register.js')
const { renderDesignToPdf } = require('@/app/api/design/preview/_render/pdf-renderer')
const { element, sample, imageData, testContext } = require('./image-samples')
const { Rehearsal, upload } = require('../media/artwork-fixture')
const { Publications } = require('./publication-fixture')
const { saveOriginal } = require('@/lib/assets/private-artwork')
const { privateSource } = require('@/lib/assets/design-source')
const { ProofArtwork } = require('@/lib/assets/proof-artwork')
const { needsPublication } = require('@/lib/assets/preview-marker')

function raster(bytes, page) {
  const number = String(page)
  const result = spawnSync('pdftoppm', ['-f', number, '-l', number, '-singlefile', '-r', '200', '-png', '-'], {
    input: bytes, timeout: 20000, maxBuffer: 8 * 1024 * 1024, windowsHide: true,
  })
  if (result.error) throw Error('Could not run pdftoppm (' + result.error.code + ')')
  assert.equal(result.status, 0, 'Poppler could not render page ' + page)
  assert.equal(result.stderr.length, 0, 'Unexpected Poppler warning on page ' + page)
  return result.stdout
}


const local = new Rehearsal()
const entries = []
for (const src of [await imageData(27, 37), await imageData(34, 23, 'jpeg', 6)]) {
  const { file, bytes } = upload(src)
  const saved = await saveOriginal(local.session(), file, bytes)
  entries.push({ inline: { src }, private: privateSource(saved.artwork) })
}
async function draw(mode, addCropMarks) {
  const [front, back] = entries.map(item => item[mode])
  const doc = sample(
    [element(front.src, { ...front, rotation: 30, opacity: 0.7 })],
    [element(back.src, { ...back, width: 210, fit: 'cover' })],
  )
  doc.backgrounds = {
    front: { image: { ...back, fit: 'contain', opacity: 0.25 } },
    back: { image: { ...front, fit: 'cover' } },
  }
  const artwork = new ProofArtwork(local.viewer, async () => local.session(), new Publications())
  const bytes = await renderDesignToPdf(doc, testContext, doc.formatId, doc.orientation, { artwork, addCropMarks })
  const pdf = await PDFDocument.load(bytes)
  assert.equal(pdf.getPageCount(), 2)
  assert.equal(pdf.catalog.has(PDFName.of('YLSPrivatePreview')), mode === 'private')
  assert.equal(needsPublication(bytes), mode === 'private')
  assert.ok(!entries.some(item => Buffer.from(bytes).includes(item.private.assetId)))
  return bytes
}
let pixels = 0
for (const crop of [true, false]) {
  const plain = await draw('inline', crop)
  const marked = await draw('private', crop)
  assert.notDeepEqual(plain, marked)
  for (const page of [1, 2]) {
    const read = bytes => sharp(raster(bytes, page)).removeAlpha().raw().toBuffer({ resolveWithObject: true })
    const left = await read(plain)
    const right = await read(marked)
    assert.deepEqual(left.info, right.info)
    assert.ok(left.data.equals(right.data), 'Changed image on page ' + page)
    pixels += left.info.width * left.info.height
  }
}
assert.ok(pixels > 4000000)
console.log('PASS four Poppler page comparisons at 200 dpi with ' + pixels + ' identical pixels')
