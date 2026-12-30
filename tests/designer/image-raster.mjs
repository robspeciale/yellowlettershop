// Opt in with node tests/designer/image-raster.mjs. Requires pdftoppm on PATH.
// --preview writes only the synthetic marked PDF to stdout for visual review.
// Never accept a path, URL or customer file. Poppler reads and writes pipes.
import { strict as assert } from 'node:assert'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PDFDocument } from 'pdf-lib'
import sharp from 'sharp'

const require = createRequire(import.meta.url)
require('../setup/register.js')
const { renderDesignToPdf } = require('@/app/api/design/preview/_render/pdf-renderer')
const { element, sample, testContext } = require('./image-samples')

const red = [208, 40, 48], green = [14, 146, 94], blue = [30, 84, 180], gold = [246, 176, 36]
const bands = [red, green, blue, gold]
const white = [255, 255, 255], paper = [236, 231, 215]

async function stripes(type) {
  const width = 240, height = 120
  const rgba = Buffer.alloc(width * height * 4)
  for (let i = 0; i < width * height; i++) {
    const stripe = Math.floor((i % width) / 60)
    rgba.set(bands[stripe], i * 4)
    rgba[i * 4 + 3] = type === 'alpha' ? [0, 128, 255, 255][stripe] : 255
  }
  const image = sharp(rgba, { raw: { width, height, channels: 4 } })
  // Encoded wide but displayed tall. EXIF 6 turns the left stripe to the top.
  if (type === 'jpeg') {
    const bytes = await image.withMetadata({ orientation: 6 }).jpeg({ quality: 100, chromaSubsampling: '4:4:4' }).toBuffer()
    return 'data:image/jpeg;base64,' + bytes.toString('base64')
  }
  return 'data:image/png;base64,' + (await image.png().toBuffer()).toString('base64')
}

export async function samplePdf(addCropMarks = true) {
  const wide = await stripes('png'), tall = await stripes('jpeg'), alpha = await stripes('alpha')
  function frame(id, src, x, y, width, height, options) {
    return element(src, { id, x, y, width, height, ...options })
  }
  const doc = sample([
    frame('wide-fit', wide, 30, 30, 120, 120),
    frame('wide-fill', wide, 180, 30, 120, 120, { fit: 'cover' }),
    frame('tall-fill', tall, 330, 30, 120, 120, { fit: 'cover' }),
    frame('tall-fit', tall, 480, 30, 100, 120, { fit: 'contain' }),
    frame('clockwise', wide, 25, 245, 160, 100, { fit: 'cover', rotation: 90 }),
    frame('translucent', alpha, 192, 240, 200, 100, { opacity: 0.5 }),
    frame('diagonal', wide, 442, 251, 120, 90, { fit: 'cover', rotation: 45 }),
    frame('hidden', wide, 0, 0, 600, 400, { hidden: true, zIndex: 2 }),
  ], [
    frame('left-bleed', wide, -60, 120, 160, 100, { fit: 'contain' }),
    frame('right-bleed', wide, 506, 242, 160, 100, { fit: 'cover' }),
  ])
  doc.backgrounds = {
    front: { color: '#ffffff', image: { src: wide, opacity: 0.25 } },
    back: { color: '#ece7d7', image: { src: tall, fit: 'contain' } },
  }
  return renderDesignToPdf(doc, testContext, doc.formatId, doc.orientation, { addCropMarks })
}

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

function blend(top, bottom, amount) {
  return top.map((value, i) => Math.round(value * amount + bottom[i] * (1 - amount)))
}

function front(check) {
  // The 2:1 background covers 625 x 425. Its centered 850-wide image has
  // stripe boundaries at 87.5, 300 and 512.5, including the bleed.
  const [rose, mint, sky, cream] = bands.map(rgb => blend(rgb, white, 0.25))
  for (const y of [-10, 410]) {
    check(-10, y, rose)
    check(82, y, rose)
    check(93, y, mint)
    check(295, y, mint)
    check(305, y, sky)
    check(507, y, sky)
    check(518, y, cream)
    check(610, y, cream)
  }
  // Contain leaves equal bars. Cover removes the outer stripes and clips
  // the excess on both axes. Check just inside and outside every frame.
  bands.forEach((color, i) => {
    check(45 + 30 * i, 90, color)
    check(530, 45 + 30 * i, color)
  })
  for (const y of [56, 124]) check(75, y, rose)
  for (const y of [64, 116]) check(75, y, green)
  for (const x of [496, 564]) check(x, 72, x < 510 ? sky : cream)
  for (const x of [504, 556]) check(x, 72, green)
  check(176, 90, mint)
  check(184, 90, green)
  check(296, 90, blue)
  check(304, 90, sky)
  check(390, 26, sky)
  check(390, 34, green)
  check(390, 146, blue)
  check(390, 154, sky)

  // Rotation must move the clipping frame and the pixels about the same center.
  for (const [i, y] of [230, 270, 320, 360].entries()) check(105, y, bands[i])
  for (const y of [209, 381]) check(105, y, mint)
  check(51, 270, rose)
  check(159, 270, mint)
  for (const [i, delta] of [-37, -14, 14, 37].entries()) check(502 + delta, 296 + delta, bands[i])
  check(454, 248, sky)
  check(550, 344, cream)
  check(463, 335, sky)
  check(541, 257, cream)

  check(217, 290, mint)
  check(267, 290, blend(green, mint, 0.5 * 128 / 255))
  check(317, 290, blend(blue, sky, 0.5))
  check(367, 290, blend(gold, sky, 0.5))
}

function back(check) {
  // The tall background leaves the solid color visible on both sides.
  for (const [i, y] of [40, 147, 253, 360].entries()) check(300, y, bands[i])
  for (const x of [190, 410]) check(x, 50, paper)
  for (const x of [198, 402]) check(x, 50, red)
  check(300, -10, red)
  check(300, 410, gold)
  check(-10, 170, green)
  check(10, 170, green)
  check(40, 170, blue)
  check(80, 170, gold)
  check(104, 170, paper)
  check(502, 290, paper)
  check(510, 290, red)
  check(610, 290, blue)
}

function margins(check) {
  for (const x of [-15, 615]) for (const y of [170, 290]) check(x, y, white)
  for (const y of [-15, 415]) check(300, y, white)
  for (const [x, dx] of [[0, -1], [600, 1]]) {
    for (const [y, dy] of [[0, -1], [400, 1]]) {
      // Eight separate crop marks with clear paper on either side.
      for (const distance of [16, 28]) {
        check(x + dx * distance, y, [0, 0, 0], 95)
        check(x, y + dy * distance, [0, 0, 0], 95)
        check(x + dx * distance, y + 2, white)
        check(x + 2, y + dy * distance, white)
      }
      check(x + dx * 36, y, white)
      check(x, y + dy * 36, white)
    }
  }
}

async function verify() {
  let checks = 0
  for (const marked of [true, false]) {
    const bytes = await samplePdf(marked)
    assert.equal((await PDFDocument.load(bytes)).getPageCount(), 2)
    for (const page of [1, 2]) {
      const { data, info } = await sharp(raster(bytes, page)).removeAlpha().raw().toBuffer({ resolveWithObject: true })
      assert.deepEqual([info.width, info.height, info.channels], marked ? [1400, 1000, 3] : [1250, 850, 3])
      // Coordinates are relative to trim in hundredths of an inch, measured
      // down from the top. The expected dimensions are independent of the renderer.
      const origin = marked ? 100 : 25
      function check(x, y, expected, tolerance = 4) {
        const index = ((origin + 2 * y) * info.width + origin + 2 * x) * 3
        const actual = data.subarray(index, index + 3)
        assert.ok(expected.every((value, i) => Math.abs(value - actual[i]) <= tolerance),
          `Page ${page} (marks ${marked}) at ${x},${y} expected ${expected}, got ${actual.join(',')}`)
        checks++
      }
      if (page === 1) front(check)
      else back(check)
      if (marked) margins(check)
    }
  }
  console.log(`Verified ${checks} RGB samples on four fictional Poppler page renders`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const options = process.argv.slice(2)
  globalThis.fetch = () => { throw Error('Unexpected network request') }
  if (!options.length) await verify()
  else if (options.length === 1 && options[0] === '--preview') process.stdout.write(await samplePdf())
  else throw Error('Expected no arguments or --preview')
}
