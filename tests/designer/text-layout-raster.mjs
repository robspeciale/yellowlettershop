// In-memory artwork and renderer. No user files or supplier access.
import { strict as assert } from 'node:assert'
import { createRequire } from 'node:module'
import { spawnSync } from 'node:child_process'
import sharp from 'sharp'

const require = createRequire(import.meta.url)
require('../setup/register.js')
require('tsconfig-paths').register({
  baseUrl: process.cwd(),
  paths: { '@/*': ['./*'], 'server-only': ['node_modules/next/dist/compiled/server-only/empty.js'] },
})
const { renderDesignToPdf } = require('@/app/api/design/preview/_render/pdf-renderer')
const { sample, testContext } = require('./image-samples')
const { createModuleElement } = require('@/components/designer/module-definitions')
const { checkLetter, sampleYellowLetter } = require('../orders/yellow-letter-sample')
const { renderOrderStatePdf } = require('@/lib/orders/render-proof')
const { TextReview } = require('@/components/designer/text-review')

async function ink(bytes, page, test) {
  const result = spawnSync('pdftoppm', ['-f', String(page), '-l', String(page), '-singlefile', '-r', '200', '-png', '-'], {
    input: bytes, timeout: 20000, maxBuffer: 8 * 1024 * 1024, windowsHide: true,
  })
  if (result.error) throw result.error
  assert.equal(result.status, 0)
  const { data, info } = await sharp(result.stdout).greyscale().raw().toBuffer({ resolveWithObject: true })
  const pixels = []
  for (let i = 0; i < data.length; i++) {
    if (data[i] > 230) continue
    // 1/8 inch bleed and two pixels per editor unit at 200 dpi.
    const x = (i % info.width + 0.5 - 25) / 2
    const y = (Math.floor(i / info.width) + 0.5 - 25) / 2
    if (test(x, y)) pixels.push({ x, y })
  }
  assert.ok(pixels.length > 200)
  return pixels
}

function checkBounds(points, item, expectedRows) {
  const angle = (item.rotation ?? 0) * Math.PI / 180
  const dx = item.width / 2, dy = item.height / 2
  const unrotated = points.map(point => {
    const u = point.x - item.x - dx, v = point.y - item.y - dy
    return { x: dx + u * Math.cos(angle) + v * Math.sin(angle), y: dy - u * Math.sin(angle) + v * Math.cos(angle) }
  })
  for (const p of unrotated) {
    assert.ok(p.x >= 0 && p.x <= item.width && p.y >= 0 && p.y <= item.height, 'Ink outside the text frame')
  }
  const ys = unrotated.map(point => point.y)
  const middle = (Math.min(...ys) + Math.max(...ys)) / 2
  assert.ok(Math.abs(middle - dy) < 0.18 * item.fontSize, 'Check vertical centering')
  const rows = expectedRows === 1 ? [unrotated] :
    [unrotated.filter(p => p.y < middle), unrotated.filter(p => p.y >= middle)]
  for (const row of rows) {
    const xs = row.map(p => p.x)
    const left = Math.min(...xs), right = Math.max(...xs)
    assert.ok(xs.length > 60)
    if (item.textAlign === 'right') assert.ok(Math.abs(right - item.width + 4) <= 3, 'Right aligned')
    else if (item.textAlign === 'center') assert.ok(Math.abs((left + right) / 2 - dx) <= 3, 'Centered')
    else assert.ok(Math.abs(left - 4) <= 3, 'Left aligned')
  }
  if (expectedRows === 2) {
    assert.ok(Math.min(...rows[1].map(p => p.y)) - Math.max(...rows[0].map(p => p.y)) >= 18)
  }
}

const heading = createModuleElement('heading', { x: 120, y: 80 }, 1)
const right = { ...heading, textAlign: 'right', content: 'Hello {{first_name}}\n\nSecond line', fontSize: 20, height: 116 }
const italic = { ...heading, fontSize: 23, fontStyle: 'italic', textAlign: 'left', fontFamily: 'times', content: 'Bright day' }
for (const [formatId, orientation] of [['letter_8_5x11', 'portrait'], ['postcard_6x9', 'landscape']]) {
  const proof = (front, back) => renderDesignToPdf({ ...sample([front], [back]), formatId, orientation },
    testContext, formatId, orientation, { addCropMarks: false })
  for (const [front, back, rows] of [
    [heading, right, 2],
    [{ ...italic, x: 200, y: 240, rotation: 30, opacity: 0.5 }, { ...heading, x: 210, y: 230, rotation: -90 }, 1],
  ]) {
    const bytes = await proof(front, back)
    checkBounds(await ink(bytes, 1, () => true), front, 1)
    checkBounds(await ink(bytes, 2, () => true), back, rows)
  }
  await assert.rejects(proof(heading, { ...heading,
    content: 'A very long name that should never disappear or overlap a neighboring line.' }),
  error => error instanceof TextReview && error.reason === 'fit')
}

await checkLetter('yellow-letter')
const yellow = sampleYellowLetter({ A6: 'available' })
const { bytes } = await renderOrderStatePdf(yellow)
for (const [index, side] of ['front', 'back'].entries()) {
  const points = await ink(bytes, index + 1, (x, y) => x > 10 && y > 10 && x < 840 && y < 1090)
  const frames = yellow.designAndContent.design.designJson.pages[side]
  const within = (point, frame) => point.x >= frame.x && point.x <= frame.x + frame.width &&
    point.y >= frame.y && point.y <= frame.y + frame.height
  assert.ok(points.every(point => frames.some(frame => within(point, frame))))
  for (const frame of frames) assert.ok(points.some(point => within(point, frame)))
}
console.log('Verified ten rendered pages, both Yellow Letter sides, four alignment scenarios per format and two overflow holds')
