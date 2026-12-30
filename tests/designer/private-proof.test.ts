import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { describe, it } from 'mocha'
import { PDFDocument } from 'pdf-lib'
import { renderDesignToPdf } from '@/app/api/design/preview/_render/pdf-renderer'
import { privateSource, sourceReference } from '@/lib/assets/design-source'
import { ProofArtwork } from '@/lib/assets/proof-artwork'
import { saveOriginal } from '@/lib/assets/private-artwork'
import { ArtworkReview } from '@/lib/assets/artwork-bytes'
import { objectPath } from '@/lib/assets/artwork-store'
import type { DesignerDocument } from '@/types/designer'
import { Rehearsal, upload } from '../media/artwork-fixture'
import { alice, bob } from '../tags/examples'
import { element, imageData, pixel, sample, testContext } from './image-samples'

const render = (doc: DesignerDocument, artwork?: ProofArtwork) =>
  renderDesignToPdf(doc, testContext, 'postcard_4x6', 'landscape', { artwork })

async function example() {
  const local = new Rehearsal()
  const { file, bytes } = upload(await imageData(17, 33, 'jpeg', 6))
  const receipt = await saveOriginal(local.session(), file, bytes)
  const source = privateSource(receipt.artwork)
  const image = element(source.src, { assetId: source.assetId, fit: 'cover' })
  const doc = sample([image], [image])
  doc.backgrounds = { back: { image: { ...source, fit: 'contain' } } }
  const reader = (owner = alice) => new ProofArtwork(owner, async () => local.session(owner))
  return { local, source, image, doc, reader, file, receipt }
}

describe('Private originals in a complete proof', () => {
  it('keeps a stable reference through JSON and renders identical bytes to the matching inline source', async () => {
    const { local, source, image, doc, reader, file, receipt } = await example()
    const stored = JSON.stringify(doc)
    assert.ok(stored.includes(receipt.artwork.sha256))
    assert.doesNotMatch(stored, /base64|https?:|jpeg|Sample #|private-artwork|file_path|token|sourceUrl/)
    assert.ok(!stored.includes(alice))
    assert.deepEqual(sourceReference(source), receipt.artwork)
    const reads = local.store.reads
    const proof = await render(JSON.parse(stored), reader())
    assert.equal(local.store.reads - reads, 2, 'one source read and one complete recheck')
    const bytes = local.store.objects.get(objectPath(alice, file.id))!.bytes
    const src = 'data:image/jpeg;base64,' + Buffer.from(bytes).toString('base64')
    const inline = { ...image, src, assetId: undefined }
    const expected = sample([inline], [inline])
    expected.backgrounds = { back: { image: { src, fit: 'contain' } } }
    assert.deepEqual(proof, await render(expected))
    assert.equal((await PDFDocument.load(proof)).getPageCount(), 2)
    assert.equal(JSON.stringify(doc), stored)
    const row = local.directory.rows.get(file.id)!
    row.filename = 'New title.jpeg'
    row.updated_at = '2026-12-26T08:20:00.123457+00:00'
    assert.deepEqual(await render(doc, reader()), proof)
    assert.equal(JSON.stringify(doc), stored)
  })

  it('validates every occurrence, including cache hits and backgrounds', async () => {
    const { doc, reader, image, source, receipt } = await example()
    await assert.rejects(render(doc), ArtworkReview)
    const other = privateSource({ ...receipt.artwork, sha256: 'f'.repeat(64) })
    for (const changed of [{ src: pixel }, { assetId: undefined }, { assetId: randomUUID() },
      { sourceUrl: source.src }, { sourceUrl: 'https://fictional.invalid/private' }, { src: source.src + '/extra' },
      { src: source.src.replace(':v1:', ':v2:') }, { src: source.src.toUpperCase() }, other]) {
      const invalid = { ...image, ...changed }
      await assert.rejects(render(sample([image], [invalid]), reader()), ArtworkReview)
      await assert.rejects(render({ ...sample([image]), backgrounds: {
        back: { image: { ...source, fit: 'cover', ...changed } },
      } }, reader()), ArtworkReview)
    }
    const absent = privateSource({ ...receipt.artwork, id: randomUUID() })
    await assert.rejects(render(sample([image], [{ ...image, ...absent }]), reader()), ArtworkReview)
    assert.deepEqual(await render(sample([{ ...image, ...absent, hidden: true }])), await render(sample()))
  })

  it('confirms all distinct originals together after a late change to the first of two files', async () => {
    const { local, file, image, reader } = await example()
    const second = upload(await imageData(9, 20))
    const receipt = await saveOriginal(local.session(), second.file, second.bytes)
    const other = { ...image, id: 'different', ...privateSource(receipt.artwork) }
    const doc = sample([image], [other])
    const control = await render(doc, reader())
    const start = local.store.reads
    local.store.afterRead = () => {
      if (local.store.reads === start + 4) local.directory.rows.get(file.id)!.team_id = bob
    }
    await assert.rejects(render(doc, reader()), ArtworkReview)
    assert.equal(local.store.reads - start, 4)
    local.store.afterRead = undefined
    local.directory.rows.get(file.id)!.team_id = null
    assert.deepEqual(await render(doc, reader()), control)
    assert.deepEqual(local.directory.issues, [])
  })

  it('withdraws access between renders or while comparing either side', async () => {
    const { local, doc, reader, file } = await example()
    const first = await render(doc, reader())
    const reads = local.store.reads
    local.viewer = bob
    await assert.rejects(render(doc, reader(bob)), ArtworkReview)
    await assert.rejects(render(doc, new ProofArtwork(alice, async () => local.session(bob))), ArtworkReview)
    assert.equal(local.store.reads, reads)
    local.viewer = alice
    let calls = 0
    const change = new ProofArtwork(alice, async () => {
      if (++calls === 2) local.directory.rows.get(file.id)!.is_public = true
      return local.session()
    })
    await assert.rejects(render(doc, change), ArtworkReview)
    local.directory.rows.get(file.id)!.is_public = false
    assert.deepEqual(await render(doc, reader()), first)
    local.store.objects.get(objectPath(alice, file.id))!.bytes[0] ^= 1
    await assert.rejects(render(doc, reader()), ArtworkReview)
  })
})
