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

const { readSample } = require('./qr-sample-reader')

// Known trim on this fixture is 9 x 6 inches plus 1/8 inch bleed per edge.
// Use the rendered pixels only. Do not read an encoder's version or payload.
async function decode(bytes, page, item, size, dpi) {
  const raster = spawnSync('pdftoppm', [
    '-f', String(page), '-l', String(page), '-singlefile', '-r', String(dpi), '-png', '-',
  ], { input: bytes, maxBuffer: 10 * 1024 * 1024, timeout: 20000, windowsHide: true })
  if (raster.error) throw raster.error
  assert.equal(raster.status, 0)
  const { data, info } = await sharp(raster.stdout).greyscale().raw().toBuffer({ resolveWithObject: true })
  assert.equal(info.width, 9.25 * dpi)
  assert.equal(info.height, 6.25 * dpi)
  const angle = (item.rotation || 0) * Math.PI / 180
  const centerX = 12.5 + item.x + item.width / 2
  const centerY = 12.5 + item.y + item.height / 2
  const spacing = Math.min(item.width, item.height) / (size + 8)
  const color = (row, col) => {
    const a = (col + 0.5 - size / 2) * spacing, b = (row + 0.5 - size / 2) * spacing
    const x = Math.floor((centerX + a * Math.cos(angle) - b * Math.sin(angle)) * dpi / 100)
    const y = Math.floor((centerY + a * Math.sin(angle) + b * Math.cos(angle)) * dpi / 100)
    return data[y * info.width + x]
  }
  const dark = (row, col) => {
    const value = color(row, col)
    assert.ok(value < 105 || value > 150, 'Low contrast at the center of a module')
    return value < 125
  }
  const answer = readSample(size, dark)
  assert.throws(() => readSample(size, (row, col) => row === 3 && col === 3 ? false : dark(row, col)), /Finder/)
  assert.notEqual(answer, 'wrong-value')
  return answer
}

const base = {
  type: 'qr', name: 'Review', id: 'fictional', foreground: '#123', background: '#fff', zIndex: 1,
  x: 95, y: 90, width: 180, height: 90,
}
let count = 0
for (const rotation of [0, 12, -37, 90]) {
  const front = { ...base, value: 'dear-{{first_name}}', rotation }
  const back = { ...base, value: 'https://yls.invalid/code', rotation: -rotation, width: 90, height: 180, opacity: 0.85 }
  const doc = { ...sample([front], [back]), formatId: 'postcard_6x9',
    backgrounds: { front: { color: '#000000' }, back: { color: '#111111' } } }
  const bytes = await renderDesignToPdf(doc, testContext, doc.formatId, 'landscape', { addCropMarks: false })
  assert.equal(await decode(bytes, 1, front, 21, 300), 'dear-Rin')
  assert.equal(await decode(bytes, 2, back, 25, 300), 'https://yls.invalid/code')
  count += 2
}

for (const [value, size] of [['one\ntwo!', 21], ['one\r\ntwo!', 21], ['letter-álamo', 21], ['https://example.invalid/detail-á', 29]]) {
  const front = { ...base, value, rotation: 12, width: 50, height: 50, y: 5 }
  const bytes = await renderDesignToPdf(sample([front]), testContext, 'postcard_6x9', 'landscape')
  assert.equal(await decode(bytes, 1, front, size, 300), value)
  count++
}
console.log('Verified', count, 'PDF pages at 300 dpi, four angles, wide and tall frames, current fields, Unicode and URLs')
