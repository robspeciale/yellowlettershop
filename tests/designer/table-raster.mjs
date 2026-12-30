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

// Read the final PDF as pixels. All measurements below are relative to
// known fixture dimensions, independently of the table layout functions.
const item = {
  id: 'grid', type: 'table', name: 'Table', x: 210, y: 205, width: 240, height: 120, zIndex: 1,
  rows: 2, columns: 2, cells: [['Sample', 'Value'], ['Sample', 'Hi {{first_name}}\nPA']], headerRow: true,
}

async function inspect(bytes, side, table) {
  const raster = spawnSync('pdftoppm', [
    '-f', String(side), '-l', String(side), '-singlefile', '-r', '200', '-png', '-',
  ], { input: bytes, maxBuffer: 8 * 1024 * 1024, timeout: 20000, windowsHide: true })
  if (raster.error) throw raster.error
  assert.equal(raster.status, 0)
  const { info, data } = await sharp(raster.stdout).greyscale().raw().toBuffer({ resolveWithObject: true })
  const angle = table.rotation * Math.PI / 180
  const cos = Math.cos(angle), sin = Math.sin(angle)
  const half = table.opacity === 0.5
  const counts = [0, 0, 0, 0]
  const rows = [0, 0]
  const grid = [0, 0]
  let shaded = 0, plain = 0
  for (let i = 0; i < data.length; i++) {
    const darkness = 255 - data[i]
    if (darkness < 3) continue
    // Remove 1/8 inch of bleed at 200 dpi, then invert the CSS rotation.
    const x = (i % info.width + 0.5 - 25) / 2 - 330
    const y = (Math.floor(i / info.width) + 0.5 - 25) / 2 - 265
    const u = 120 + x * cos + y * sin, v = 60 - x * sin + y * cos
    assert.ok(u > -0.9 && u < 240.9 && v > -0.9 && v < 120.9, 'Ink outside the grid')
    if (u > 90 && u < 106 && v > 9 && v < 19) shaded++
    if (u > 90 && u < 106 && v > 70 && v < 80) plain++
    if (v > 64 && v < 116 && u > 116 && u < 124) {
      if (darkness > 30) grid[0]++
      grid[1] = Math.max(grid[1], darkness)
    }
    if (darkness < (half ? 84 : 163)) continue
    const c = u < 120 ? 0 : 1, r = v < 60 ? 0 : 1
    const localX = u - c * 120, localY = v - r * 60
    assert.ok(localX >= 2 && localX < 90 && localY > 7 && localY < 53, 'Ink outside its cell')
    counts[r * 2 + c]++
    if (r === 1 && c === 1) rows[localY < 30 ? 0 : 1]++
  }
  assert.equal(plain, 0)
  if (table.headerRow) {
    assert.ok(shaded > 540)
    assert.ok(counts[0] > counts[2] * 1.12, 'Expected a heavier header')
  } else {
    assert.equal(shaded, 0)
    assert.ok(Math.abs(counts[0] - counts[2]) < 80)
  }
  assert.ok(counts.every(n => n > 70), 'All four cells should print')
  assert.ok(rows.every(n => n > 45), 'Both lines should print')
  assert.ok(grid[0] > 75, 'Missing vertical divider')
  assert.ok(grid[1] >= (half ? 38 : 75) && grid[1] <= (half ? 54 : 104), 'Check strokes and opacity')
}

for (const [formatId, orientation] of [['letter_8_5x11', 'portrait'], ['postcard_6x9', 'landscape']]) {
  for (const pair of [[0, 8], [30, -90]]) {
    const front = { ...item, rotation: pair[0], opacity: 1 }
    const back = { ...item, rotation: pair[1], opacity: 0.5, headerRow: pair[1] !== -90 }
    const bytes = await renderDesignToPdf({ ...sample([front], [back]), formatId, orientation },
      testContext, formatId, orientation, { addCropMarks: false })
    await inspect(bytes, 1, front)
    await inspect(bytes, 2, back)
  }
}
// With group opacity the header and body have the same darkest text
// over black. A separately faded header under the text lightens the ink.
const dark = { ...sample([{ ...item, opacity: 0.5 }]), backgrounds: { front: { color: '#000000' } } }
const bytes = await renderDesignToPdf(dark, testContext, 'letter_8_5x11', 'portrait', { addCropMarks: false })
const result = spawnSync('pdftoppm', ['-f', '1', '-l', '1', '-singlefile', '-r', '400', '-png', '-'], {
  input: bytes, timeout: 20000, maxBuffer: 8 * 1024 * 1024, windowsHide: true,
})
if (result.error) throw result.error
assert.equal(result.status, 0)
const { data, info } = await sharp(result.stdout).greyscale().raw().toBuffer({ resolveWithObject: true })
const value = (x, y) => data[(50 + 4 * (205 + y)) * info.width + 50 + 4 * (210 + x)]
assert.ok(value(90, 30) > 115 && value(90, 30) < 128)
assert.equal(value(90, 90), 0)
assert.ok(Math.abs(value(120, 15) - value(120, 75)) <= 2, 'Header grid was faded twice')
assert.ok(value(120, 15) > 70 && value(120, 15) < 90)
let ink = 255
for (let x = 5; x < 60; x++) for (let y = 20; y < 40; y++) ink = Math.min(ink, value(x, y))
assert.ok(ink > 5 && ink < 22, 'Check grouped table opacity')
console.log('Verified nine pages, four angles, header shading, text weight, grid opacity and explicit lines')
