import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { describe, it } from 'mocha'
import { PDFDocument } from 'pdf-lib'
import { markProtectedPreview } from '@/lib/assets/preview-marker'
import { ProofArtwork } from '@/lib/assets/proof-artwork'
import { saveOriginal } from '@/lib/assets/private-artwork'
import { ArtworkReview } from '@/lib/assets/artwork-bytes'
import { preparePublication, reopenPublication } from '@/lib/assets/preview-publication'
import { previewLifetimeMs } from '@/lib/orders/preview-retention'
import { Rehearsal, upload, lost } from '../media/artwork-fixture'
import { alice, bob } from '../tags/examples'
import { imageData } from './image-samples'
import { Publications } from './publication-fixture'

async function example() {
  const db = new Rehearsal()
  const first = upload(), second = upload(await imageData(5, 11))
  let log = new Publications()
  const open = (owner = alice) => new ProofArtwork(owner, async () => db.session(owner), log)
  const work = open()
  for (const { file, bytes } of [first, second]) {
    const { artwork } = await saveOriginal(db.session(), file, bytes)
    await work.original(artwork)
  }
  const id = randomUUID(), path = alice + '/' + id + '.pdf'
  const document = await PDFDocument.create()
  document.addPage()
  document.addPage()
  markProtectedPreview(document)
  const pdf = Buffer.from(await document.save())
  const sender = { id: randomUUID(), binding: 'd'.repeat(64) }
  const context = { kind: 'designer' as const, owner: alice, id, pdf, sender }
  const reserve = () => preparePublication(work, context, db.now, () => db.now)
  const check = (key?: string) => reopenPublication(open(), context, key, () => db.now)
  const restart = () => { log = log.restart(); return log }
  return { db, first, second, open, reserve, check, restart, log, context, path }
}

describe('Server-only proof publication', () => {
  it('prevents a partial or interrupted registration from becoming an issued preview', async () => {
    const { log, reserve, check, restart, path } = await example()
    const pending = await reserve()
    const marker = pending.marker
    assert.match(marker!, /^[0-9a-f]{64}$/)
    assert.equal(log.rows.get(path)?.status, 'pending')
    assert.equal(await check(marker), false)
    assert.equal(await check(), false)
    await assert.rejects(reserve(), ArtworkReview)
    await pending.confirm()
    assert.equal(await check(marker), true)
    assert.equal(await check(), false)
    assert.equal(await check('0'.repeat(64)), false)
    await assert.rejects(pending.confirm(), ArtworkReview)
    assert.equal(log.reservations, 1)
    assert.equal(log.confirmations, 1)
    const restarted = restart()
    assert.equal(await check(marker), true)
    assert.equal(restarted.confirmations, 0)
    restarted.rows.clear()
    assert.equal(await check(marker), false)
  })

  it('binds the entire original set, owner, route, ID, sender, file and dates', async () => {
    const { log, reserve, check, path, db, context, open, first } = await example()
    const claim = await reserve()
    await claim.confirm()
    const original = log.rows.get(path)!
    const manifest = original.manifest
    assert.equal(manifest.originals.length, 2)
    const marker = claim.marker!
    const read = (delta: Partial<typeof context>) =>
      reopenPublication(open(), { ...context, ...delta }, marker, () => db.now)
    assert.equal(await read({ sender: undefined }), false)
    assert.equal(await read({ sender: { ...context.sender, id: randomUUID() } }), false)
    assert.equal(await read({ sender: { ...context.sender, binding: '0'.repeat(64) } }), false)
    assert.equal(await read({ id: randomUUID() }), false)
    assert.equal(await read({ owner: bob }), false)
    assert.equal(await read({ pdf: Buffer.from('other') }), false)
    assert.equal(await reopenPublication(open(), { ...context, kind: 'checkout', sender: undefined },
      marker, () => db.now), false)
    for (const changed of [
      { originals: [] }, { originals: manifest.originals.slice(1) },
      { originals: [manifest.originals[0], manifest.originals[0]] },
      { originals: manifest.originals.map(item => ({ ...item, sha256: '2'.repeat(64) })) },
      { issued: manifest.issued + 1 }, { sender: undefined }, { owner: bob },
      { id: randomUUID() }, { pdfHash: 'a'.repeat(64) },
    ]) {
      log.rows.set(path, { ...original, manifest: { ...manifest, ...changed } })
      assert.equal(await check(marker), false)
    }
    log.rows.set(path, original)
    db.directory.rows.get(first.file.id)!.filename = 'Renamed.png'
    assert.equal(await check(marker), true)
    db.viewer = bob
    assert.equal(await check(marker), false)
    db.viewer = alice
    const entry = db.directory.rows.get(first.file.id)!
    let checks = 0
    log.afterRead = () => {
      if (++checks === 2) entry.team_id = bob
    }
    assert.equal(await check(marker), false)
    assert.equal(checks, 2)
    log.afterRead = undefined
    entry.team_id = null
    assert.equal(await check(marker), true)
  })

  it('keeps the first deadline despite retries, delayed confirmation and clock changes', async () => {
    const { db, reserve, check, log, open, context } = await example()
    const start = db.now, end = start + previewLifetimeMs
    const claim = await reserve()
    db.now = start - 1
    await assert.rejects(claim.confirm(), ArtworkReview)
    assert.equal(log.confirmations, 0)
    db.now = end - 1
    await claim.confirm()
    assert.equal(await check(claim.marker), true)
    assert.equal(await reopenPublication(open(), context, claim.marker, () => db.now, async () => {
      db.now = end
      return true
    }), false)
    assert.equal(await check(claim.marker), false)
    await assert.rejects(reserve(), ArtworkReview)
    assert.equal(log.confirmations, 1)
    const slow = await example()
    const late = await slow.reserve()
    slow.db.store.afterRead = () => { slow.db.now = end }
    await assert.rejects(late.confirm(), ArtworkReview)
    assert.equal(slow.log.confirmations, 0)
    assert.equal(await slow.check(late.marker), false)
  })

  it('publishes only once across competing confirmations with no new reservation', async () => {
    const { reserve, check, log } = await example()
    const claim = await reserve()
    const results = await Promise.allSettled([claim.confirm(), claim.confirm()])
    assert.equal(results.filter(x => x.status === 'fulfilled').length, 1)
    assert.equal(log.reservations, 1)
    assert.equal(log.confirmations, 1)
    assert.equal(await check(claim.marker), true)
  })

  it('withholds a lost response and reads only a complete existing receipt after restart', async () => {
    for (const step of ['afterReserve', 'afterConfirm'] as const) {
      const { log, reserve, restart, path, check } = await example()
      log[step] = lost
      await assert.rejects(async () => (await reserve()).confirm(), ArtworkReview)
      const entry = restart().rows.get(path)!
      assert.equal(await check(entry.fingerprint), step === 'afterConfirm')
      assert.equal(log.reservations, 1)
      assert.equal(log.confirmations, step === 'afterConfirm' ? 1 : 0)
    }
  })
})
