// Node 22.13+ · Offline, fictional PDFs only. Run from the repository root.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mock } from 'node:test'
import { PDFDocument, rgb } from 'pdf-lib'
import { decodeProofPages } from '../../scripts/redstone-proof-pages.mjs'

const require = createRequire(import.meta.url)
require('../setup/register.js')
require('tsconfig-paths').register({
  baseUrl: process.cwd(),
  paths: { '@/*': ['./*'], 'server-only': ['node_modules/next/dist/compiled/server-only/empty.js'] },
})

// Isolate one page at a time. Keep the shared decoder's two-page limit.
async function comparePage(batch, index, original) {
  const single = await PDFDocument.create()
  const [page] = await single.copyPages(batch, [index])
  single.addPage(page)
  const [actual] = await decodeProofPages(await single.save())
  assert.equal(actual.width, original.width)
  assert.equal(actual.height, original.height)
  assert.equal(actual.images, original.images)
  assert.deepEqual(actual.text, original.text, 'Text or position changed')
  assert.ok(Buffer.from(actual.pixels).equals(original.pixels), 'Visible page changed')
}

async function exercise(kind) {
  const { fictionalRun } = require('./personalized-fixture')
  const { assembleFictionalBatch } = require('@/lib/fulfillment/combined-pages')
  const { output, source, mailing } = await fictionalRun(kind)
  assert.equal(mailing.verify(source, output).status, 'matched')
  const { pdf, pages } = await assembleFictionalBatch(structuredClone(output))
  const batch = await PDFDocument.load(pdf)
  const letter = kind === 'letter'
  const sides = letter ? ['front', 'back', 'envelope'] : ['front', 'back']
  const count = letter ? 9 : 6
  assert.equal(batch.getPageCount(), count)
  assert.equal(pages.length, count)
  let index = 0
  for (const piece of output.pieces) {
    const originals = await decodeProofPages(piece.pdf)
    assert.equal(originals.length, 2)
    if (letter) originals.push(...await decodeProofPages(piece.envelope))
    assert.equal(originals.length, sides.length)
    for (const [offset, original] of originals.entries()) {
      const entry = pages[index]
      assert.equal(entry.page, index + 1)
      assert.equal(entry.rowNumber, piece.rowNumber)
      assert.equal(entry.ref, piece.ref)
      assert.equal(entry.side, sides[offset])
      await comparePage(batch, index, original)
      if (index === count - 1) {
        // The final recipient's address still extracts correctly under opaque ink.
        batch.getPage(index).drawRectangle({
          x: letter ? 88 : 210, y: 144, width: 40, height: 12, color: rgb(1, 1, 1),
        })
        const masked = await PDFDocument.load(await batch.save())
        await assert.rejects(comparePage(masked, index, original), /Visible page changed/)
      }
      index++
    }
  }
  assert.equal(index, count)
  console.log(kind, count, 'combined pages matched independently. Covered final address rejected.')
}

const network = mock.method(globalThis, 'fetch', async () => { throw Error('Offline only') })
try {
  for (const kind of ['letter', 'postcard']) await exercise(kind)
  assert.equal(network.mock.callCount(), 0)
} finally {
  network.mock.restore()
}
