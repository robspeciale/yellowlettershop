// Independent test reader for short fictional, single byte-mode QR samples.
// The caller measures each module from the final page, including the border.
// No encoder, production code, image lookups or error correction here.
import { strict as assert } from 'node:assert'

type Sample = (row: number, column: number) => boolean

// Level M format words in mask order. Require both copies to agree exactly.
const formats = [0x5412, 0x5125, 0x5e7c, 0x5b4b, 0x45f9, 0x40ce, 0x4f97, 0x4aa0]
function readMask(size: number, dark: Sample) {
  let first = 0, second = 0
  for (let i = 0; i < 15; i++) {
    const vertical = i < 6 ? i : i < 8 ? i + 1 : size - 15 + i
    const horizontal = i < 8 ? size - 1 - i : i === 8 ? 7 : 14 - i
    if (dark(vertical, 8)) first += 2 ** i
    if (dark(8, horizontal)) second += 2 ** i
  }
  assert.equal(first, second, 'QR format copies disagree')
  const mask = formats.indexOf(first)
  assert.ok(mask >= 0, 'Unexpected QR format')
  return (y: number, x: number) => {
    const p = x * y, parity = (x + y) % 2
    return [
      parity, y % 2, x % 3, (x + y) % 3,
      (Math.floor(y / 2) + Math.floor(x / 3)) % 2,
      p % 2 + p % 3, (p % 2 + p % 3) % 2, (p % 3 + parity) % 2,
    ][mask] === 0
  }
}

export function readSample(size: number, dark: Sample) {
  const capacity = new Map([[21, 14], [25, 26], [29, 42]]).get(size)
  assert.ok(capacity, 'Use a version 1, 2 or 3 sample')
  for (let i = -4; i < size + 4; i++) for (let j = -4; j < size + 4; j++) {
    if (Math.min(i, j) < 0 || Math.max(i, j) >= size) assert.equal(dark(i, j), false, 'Quiet zone')
  }
  for (const [x, y] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) {
      const distance = Math.max(Math.abs(a), Math.abs(b))
      assert.equal(dark(y + a, x + b), distance <= 1 || distance === 3, 'Finder or separator')
    }
  }
  for (let i = 8; i < size - 8; i++) {
    assert.equal(dark(i, 6), i % 2 === 0, 'Column timing')
    assert.equal(dark(6, i), i % 2 === 0, 'Row timing')
  }
  assert.equal(dark(size - 8, 8), true, 'Dark module')
  const masked = readMask(size, dark)
  const bits = []
  let up = true
  for (let right = size - 1; right > 0; right -= 2) {
    if (right === 6) right--
    for (let i = 0; i < size; i++) {
      const y: number = up ? size - i - 1 : i
      for (const x of [right, right - 1]) {
        if (x === 6 || y === 6 || (x < 9 && (y < 9 || y >= size - 8)) ||
            (y < 9 && x >= size - 8)) continue
        const distance = Math.max(Math.abs(x - (size - 7)), Math.abs(y - (size - 7)))
        if (size > 21 && distance <= 2) {
          assert.equal(dark(y, x), distance !== 1, 'Alignment pattern')
          continue
        }
        bits.push(dark(y, x) !== masked(y, x) ? '1' : '0')
      }
    }
    up = !up
  }
  const stream = bits.join('')
  assert.equal(stream.slice(0, 4), '0100', 'Use byte mode')
  const length = parseInt(stream.slice(4, 12), 2)
  assert.ok(length > 0 && length <= capacity, 'Payload length')
  const end = 12 + 8 * length
  assert.equal(stream.slice(end, end + 4), '0000', 'Terminator')
  const bytes = new Uint8Array(length)
  for (let k = 0; k < length; k++) bytes[k] = parseInt(stream.slice(12 + k * 8, 20 + k * 8), 2)
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
}
