import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { JSDOM } from 'jsdom'
import { loadDesignBackup, prepareDesignSave, recoverDesign, storeDesignBackup } from '@/app/design/customize/recovery'
import type { NextRequest } from 'next/server'
import { privateSource } from '@/lib/assets/design-source'
import { saveOriginal } from '@/lib/assets/private-artwork'
import { objectPath } from '@/lib/assets/artwork-store'
import { Rehearsal, upload } from '../media/artwork-fixture'
import { element, imageData, sample } from './image-samples'
import { Publications } from './publication-fixture'
import { previewExercise, stub } from './image-review.fixture'

async function run() {
  const kind = process.argv[2]
  const local = new Rehearsal()
  const publications = new Publications()
  let enabled = false
  const result = await previewExercise(kind, async () => {
    // Keep the actual viewer check and storage authorization code. Only
    // the service selection, database and sign-ins are fictional.
    stub('@/lib/mailing-lists/paused-routes', { callerTables: async () => local.session().db })
    const access = await import('@/lib/assets/artwork-access')
    const original = access.proofArtwork
    stub('@/lib/assets/artwork-access', {
      ...access,
      proofArtwork: (req: NextRequest, owner: string) => enabled
        ? original(req, owner, { store: local.store, clock: local.clock, publications })
        : original(req, owner),
    })
  })
  const { post, checkout, receipts, buckets, owners: [a, b], events, expectedError, imageDimensions, registered } = result
  const input = upload(await imageData(20, 13))
  local.viewer = a
  const saved = await saveOriginal(local.session(a), input.file, input.bytes)
  const source = privateSource(saved.artwork)
  const original = sample([element(source.src, { assetId: source.assetId })])
  original.backgrounds = { back: { image: { ...source, fit: 'cover' } } }
  const win = new JSDOM('', { url: 'http://127.0.0.1:3010/' }).window
  const target = { id: randomUUID() }, draftId = randomUUID()
  Object.defineProperty(globalThis, 'window', { configurable: true, value: win })
  const doc = (() => {
    try {
      assert.ok(storeDesignBackup(a, draftId, { document: original, target }))
      assert.equal(loadDesignBackup(b, draftId), null)
      assert.equal(loadDesignBackup(a, randomUUID()), null)
      const snapshot = win.localStorage.getItem(win.localStorage.key(0)!)!
      assert.doesNotMatch(snapshot, /private-artwork|base64|file_path|Sample #|https?:|token|\.png/)
      const recovery = recoverDesign(undefined, loadDesignBackup(a, draftId))!
      assert.deepEqual(recovery.target, target)
      const prepared = prepareDesignSave(recovery.document, recovery.target!)
      assert.equal(prepared.method, 'POST')
      const saved = JSON.parse(JSON.stringify(prepared.request))
      assert.equal(saved.creationId, target.id)
      const remote = recoverDesign({
        designId: saved.creationId, designJson: saved.designState, variablesUsed: [], isCustomDesign: true,
      }, null)!.document
      assert.deepEqual(remote.pages, original.pages)
      assert.deepEqual(remote.backgrounds, original.backgrounds)
      return remote
    } finally {
      win.close()
      Reflect.deleteProperty(globalThis, 'window')
    }
  })()
  const stored = JSON.stringify(doc)

  const denied = async (owner: string, viewer: string | null, written = 0) => {
    const before = receipts.length, approvals = registered.length
    const res = await post(owner, doc, viewer)
    // Reject a conflicting viewer before opening the draft. An abort after
    // upload must withhold the handle even when the file was already stored.
    const conflict = viewer && viewer !== owner
    const interrupted = events.signal?.aborted
    assert.equal(res.status, conflict || interrupted ? 409 : 400)
    assert.deepEqual(await res.json(), {
      error: conflict ? 'Open this mailing again.' : interrupted ? 'Review interrupted.' : expectedError,
    })
    assert.equal(receipts.length, before + written)
    assert.equal(registered.length, approvals)
  }
  const reads = local.store.reads
  await denied(a, a)
  enabled = true
  await denied(a, null)
  await denied(a, b)
  await denied(b, b)
  assert.equal(local.store.reads, reads)

  async function valid() {
    const before = receipts.length, approvals = registered.length
    const res = await post(a, doc, a)
    assert.equal(res.status, 200)
    const reply = await res.json()
    assert.doesNotMatch(JSON.stringify(reply), /private-artwork|file_path|original_filename|sha256|token|base64/)
    const id = checkout ? reply.proofId : reply.previewId
    const path = checkout ? '/api/orders/proof' : '/api/design/preview'
    assert.equal(checkout ? reply.proofUrl : reply.pdfUrl, path + '?id=' + id)
    assert.equal(receipts.length, before + 1)
    assert.equal(registered.length, approvals + (checkout ? 1 : 0))
    const file = receipts[before]
    assert.equal(file.path, a + (checkout ? '/proofs/' : '/') + id + '.pdf')
    assert.equal(buckets[before], 'design-previews')
    assert.deepEqual(await imageDimensions(file.bytes), [[[20, 13]], [[20, 13]]])
    return file
  }
  const first = await valid()
  const row = local.directory.rows.get(input.file.id)!
  row.filename = 'Revised display.png'
  row.updated_at = '2026-12-26T08:20:00.123457+00:00'
  const retry = await valid()
  assert.notEqual(retry.path, first.path)
  assert.deepEqual(retry.bytes, first.bytes)
  const object = local.store.objects.get(objectPath(a, input.file.id))!
  object.bytes[12] ^= 1
  await denied(a, a)
  object.bytes[12] ^= 1
  local.store.afterRead = () => { row.is_public = true }
  await denied(a, a)
  local.store.afterRead = undefined
  row.is_public = false

  // An upload may have completed before access changed. No approval record
  // or PDF handle may escape. Retain the unlinked temporary file for review.
  events.afterUpload = () => { row.team_id = b }
  await denied(a, a, 1)
  events.afterUpload = undefined
  row.team_id = null
  // Final sender and quote checks can outlast artwork authorization.
  events.afterSelection = () => { row.is_public = true }
  await denied(a, a, 1)
  assert.equal(row.is_public, true)
  row.is_public = false
  const controller = new AbortController()
  events.signal = controller.signal
  events.afterSelection = () => controller.abort()
  await denied(a, a, 1)
  assert.equal(controller.signal.aborted, true)
  events.signal = events.afterSelection = undefined
  if (checkout) {
    // An in-flight sample record may still finish. Suppress its handle.
    events.afterRegistration = () => { row.team_id = b }
    const before = registered.length
    const reply = await post(a, doc, a)
    assert.equal(reply.status, 400)
    assert.deepEqual(await reply.json(), { error: expectedError })
    assert.equal(registered.length, before + 1)
    events.afterRegistration = undefined
    row.team_id = null
  }
  const corrected = await valid()
  assert.deepEqual(corrected.bytes, first.bytes)
  assert.equal(new Set(receipts.map(record => record.path)).size, receipts.length)
  assert.equal(JSON.stringify(doc), stored)
  local.assertSingle()
  console.log('Verified protected image ' + kind)
}

run().catch(error => { console.error(error); process.exitCode = 1 })
