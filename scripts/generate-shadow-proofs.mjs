// Run from the project root on Node 22.13+. This script accepts no input files or external URLs.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { lstat, mkdir, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { createCanvas, ImageData } from '@napi-rs/canvas'
import { decodeProofPages } from './redstone-proof-pages.mjs'
import { fictionalPdf } from './shadow-fixtures.mjs'

const require = createRequire(import.meta.url)
require('../tests/setup/register.js')
const { compareProofs } = require('../lib/fulfillment/proof-comparison')
const { buildRedstoneCsv } = require('../lib/fulfillment/redstone-core')
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const base64 = bytes => Buffer.from(bytes).toString('base64')
const cache = new URL('../.cache/', import.meta.url)
const grades = { zip: 'D', match: 'A', offer: 'D', minor: 'B', noise: 'C', failed: 'E' }

async function render(bytes) {
  const pages = await decodeProofPages(bytes)
  assert.equal(pages.length, 2)
  return pages.map(({ pixels, width, height }) => {
    assert.deepEqual([width, height], [1008, 720])
    const canvas = createCanvas(width, height)
    const context = canvas.getContext('2d')
    context.putImageData(new ImageData(new Uint8ClampedArray(pixels), width, height), 0, 0)
    return canvas.toDataURL('image/png')
  })
}

async function prepare() {
  const original = await fictionalPdf('original')
  const expected = await fictionalPdf('expected')
  const approvedCsv = buildRedstoneCsv([{ first_name: 'Morgan', last_name: 'Example',
    address_line_1: '200 Test Avenue', address_line_2: 'Unit 8', city: 'Boston', state: 'MA', zip_code: '02108-0005' }])
  const fixtures = { version: 1, original: await render(original), expected: await render(expected), variants: {} }
  const reference = { version: 1, original: base64(original), expected: base64(expected), approvedCsv, variants: {} }
  assert.equal(fixtures.original[0], fixtures.expected[0])
  assert.notEqual(hash(fixtures.original[1]), hash(fixtures.expected[1]))
  const options = { approvedCsv, expectedMergedPdf: expected, decode: decodeProofPages }
  for (const [variant, grade] of Object.entries(grades)) {
    const bytes = await fictionalPdf(variant)
    const comparison = await compareProofs(original, bytes, options)
    assert.equal(comparison.grade, grade, variant + ' ' + JSON.stringify(comparison.issues))
    assert.equal(comparison.originalSha256, hash(original))
    assert.equal(comparison.listRevision, hash(approvedCsv))
    assert.equal(comparison.proofSha256, hash(bytes))
    for (const issue of comparison.issues) assert.doesNotMatch(issue.location, /Infinity|NaN/)
    const pages = []
    if (variant === 'failed') {
      await assert.rejects(decodeProofPages(bytes), /Invalid PDF/)
    } else {
      pages.push(...await render(bytes))
      for (const side of [0, 1]) {
        const changed = variant !== 'match' && side === (variant === 'zip' ? 1 : 0)
        assert.equal(pages[side] !== fixtures.expected[side], changed, variant + ' side ' + side)
      }
    }
    fixtures.variants[variant] = { pages, comparison }
    reference.variants[variant] = base64(bytes)
  }
  const { zip, match, offer, minor, noise } = fixtures.variants
  assert.ok(zip.comparison.issues.some(issue => issue.page === 2 &&
    issue.expected === 'Boston MA 02108-0005' && issue.actual === 'Boston MA 02108-0006'))
  assert.ok(offer.comparison.issues.some(issue => issue.page === 1 &&
    issue.expected === 'Save $10 on membership.' && issue.actual === 'Save $15 on membership.'))
  assert.match(minor.comparison.issues[0].actual, /^1 changed, maximum channel difference 1$/)
  assert.match(noise.comparison.issues[0].actual, /^6 changed, maximum channel difference 1$/)
  assert.deepEqual(minor.comparison.pixelEvidence, { total: 1, peak: 1, critical: false })
  assert.deepEqual(noise.comparison.pixelEvidence, { total: 6, peak: 1, critical: false })
  assert.equal(match.comparison.issues.length, 0)
  assert.equal(new Set(Object.values(fixtures.variants).map(item => item.comparison.proofSha256)).size, 6)
  const publicJson = JSON.stringify(fixtures)
  const privateJson = JSON.stringify({ ...reference, fixturesSha256: hash(publicJson) })
  return { publicJson, privateJson }
}

// The two ignored cache files can be regenerated. Neither belongs in public/.
// A reader must reject an incomplete pair before displaying any proof.
async function saveOrCheck(name, data, checkOnly) {
  const file = new URL(name, cache)
  const stat = await lstat(file).catch(error => {
    if (error.code !== 'ENOENT') throw error
    return null
  })
  if (stat && (!stat.isFile() || stat.nlink !== 1)) throw Error('Expected a regular local cache file')
  if (!checkOnly) await writeFile(file, data, { mode: 0o600, flag: stat ? 'w' : 'wx' })
  assert.equal(hash(await readFile(file)), hash(data), 'Regenerate both shadow fixture files')
}

async function main() {
  const checkOnly = process.argv[2] === '--check'
  if (process.argv.length !== (checkOnly ? 3 : 2)) throw Error('The only supported option is --check')
  const { publicJson, privateJson } = await prepare()
  if (!checkOnly) await mkdir(cache, { recursive: true })
  assert.ok((await lstat(cache)).isDirectory(), 'Expected the local project cache directory')
  await saveOrCheck('yls-shadow-reference.json', privateJson, checkOnly)
  await saveOrCheck('yls-shadow-fixtures.json', publicJson, checkOnly)
}

const fetch = globalThis.fetch
let requests = 0
globalThis.fetch = async () => {
  requests++
  throw Error('Unexpected network request in the shadow fixture generator.')
}
try {
  await main()
  assert.equal(requests, 0)
  console.log('Verified six fictional proofs, grades A–E, both saved file hashes and zero fetch calls.')
} finally {
  globalThis.fetch = fetch
}
