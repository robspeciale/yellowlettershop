import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { mock } from 'node:test'
import { NextRequest } from 'next/server'
import { privateSource } from '@/lib/assets/design-source'
import { saveOriginal } from '@/lib/assets/private-artwork'
import { objectPath } from '@/lib/assets/artwork-store'
import { previewLifetimeMs } from '@/lib/orders/preview-retention'
import { Rehearsal, upload } from '../media/artwork-fixture'
import { element, sample } from './image-samples'
import { Publications } from './publication-fixture'
import { previewExercise, stub } from './image-review.fixture'

async function run() {
  const kind = process.argv[2]
  const local = new Rehearsal()
  let log = new Publications()
  let enabled = true
  const details = await previewExercise(kind, async () => {
    stub('@/lib/mailing-lists/paused-routes', { callerTables: async () => local.session().db })
    const access = await import('@/lib/assets/artwork-access')
    const open = access.proofArtwork
    stub('@/lib/assets/artwork-access', {
      ...access,
      proofArtwork: (req: NextRequest, owner: string) => enabled
        ? open(req, owner, { store: local.store, clock: local.clock, publications: log })
        : open(req, owner),
    })
  }, true)
  const { post, read, checkout, receipts, owners: [a, b], events, forbidden } = details
  const input = upload()
  local.viewer = a
  const saved = await saveOriginal(local.session(a), input.file, input.bytes)
  const ref = privateSource(saved.artwork)
  const doc = sample([element(ref.src, { assetId: ref.assetId })])
  const row = local.directory.rows.get(input.file.id)!
  const url = 'https://preview.invalid/api/' + (checkout ? 'orders/proof' : 'design/preview')
  const now = Date.now()
  local.now = now
  mock.method(Date, 'now', () => local.now)

  async function get(file: typeof receipts[number], status: number, viewer = a, active = viewer) {
    const id = file.path.split('/').pop()!.split('.')[0]
    const headers = { authorization: 'Bearer ' + active, 'X-YLS-Viewer': viewer }
    const response = await read(new NextRequest(url + '?id=' + id, {
      headers: events.cookie === undefined ? headers : {}, signal: events.signal,
    }), {})
    assert.equal(response.status, status)
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
    assert.equal(response.headers.has('location'), false)
    if (status === 200) {
      assert.equal(response.headers.get('content-type'), 'application/pdf')
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), file.bytes)
    } else {
      assert.doesNotMatch(await response.text(), /%PDF|storage|internal|artwork|sha256|fingerprint|token/i)
    }
  }
  if (!checkout) events.afterSelection = () => undefined
  const success = await post(a, doc, a)
  events.afterSelection = undefined
  assert.equal(success.status, 200)
  const first = receipts[0]
  await get(first, 200)
  await get(first, 404, b)
  row.is_public = true
  await get(first, 404)
  row.is_public = false
  await get(first, 404, b, a)
  await get(first, 401, a, randomUUID())

  // Anchor navigation carries cookies only. Recheck identity after any delay.
  events.cookie = a
  await get(first, 200)
  events.cookie = b
  await get(first, 404)
  events.cookie = null
  await get(first, 401)
  events.cookie = a
  local.store.afterRead = () => { events.cookie = b }
  await get(first, 404)
  local.store.afterRead = undefined
  events.cookie = undefined
  const interrupted = new AbortController()
  events.signal = interrupted.signal
  local.store.afterRead = () => interrupted.abort()
  await get(first, 404)
  assert.equal(interrupted.signal.aborted, true)
  events.signal = local.store.afterRead = undefined

  // The saved sender or active checkout proof can change while an
  // independent original is being checked.
  local.store.afterRead = () => {
    if (checkout) events.replaced = true
    else events.senderBinding = '0'.repeat(64)
  }
  await get(first, 404)
  local.store.afterRead = undefined
  events.replaced = events.senderBinding = undefined
  await get(first, 200)

  const metadata = (first.options as { metadata: Record<string, string> }).metadata
  assert.equal(metadata.yls_preview, 'temporary-v1')
  assert.match(metadata.yls_publication, /^[0-9a-f]{64}$/)
  assert.doesNotMatch(JSON.stringify(metadata), /assetId|file_path|filename|sha256|token|base64/)
  assert.ok(!JSON.stringify(metadata).includes(input.file.id))
  assert.equal(log.rows.get(first.path)?.status, 'confirmed')
  log = log.restart()
  await get(first, 200)
  const marker = metadata.yls_publication
  delete metadata.yls_publication
  await get(first, 404)
  const held = log.rows.get(first.path)!
  log.rows.delete(first.path)
  await get(first, 404)
  enabled = false
  await get(first, 404)
  enabled = true
  log.rows.set(first.path, held)
  metadata.yls_publication = '1'.repeat(64)
  await get(first, 404)
  metadata.yls_publication = marker
  const prior = first.bytes
  first.bytes = Buffer.concat([prior, Buffer.from('other')])
  await get(first, 404)
  first.bytes = prior
  const target = local.store.objects.get(objectPath(a, input.file.id))!
  target.bytes[7] ^= 1
  await get(first, 404)
  target.bytes[7] ^= 1
  const record = log.rows.get(first.path)!
  log.rows.delete(first.path)
  await get(first, 404)
  log.rows.set(first.path, record)
  enabled = false
  await get(first, 404)
  enabled = true
  log.unavailable = true
  await get(first, 404)
  log.unavailable = false
  events.afterDownload = () => { row.team_id = b }
  await get(first, 404)
  events.afterDownload = undefined
  row.team_id = null
  local.now = now + previewLifetimeMs - 1
  await get(first, 200)
  local.store.afterRead = () => { local.now++ }
  await get(first, 404)
  local.store.afterRead = undefined
  assert.equal(local.now, now + previewLifetimeMs)
  await get(first, 404)

  // The owner may know an orphan's name. That does not prove publication.
  events.afterUpload = () => { row.team_id = b }
  const bad = await post(a, doc, a)
  assert.equal(bad.status, 400)
  assert.equal(receipts.length, 2)
  events.afterUpload = undefined
  row.team_id = null
  const orphan = receipts[1]
  log = log.restart()
  assert.equal(log.rows.get(orphan.path)?.status, 'pending')
  await get(orphan, 404)
  const retried = await post(a, doc, a)
  assert.equal(retried.status, 200)
  const fresh = receipts[2]
  assert.notEqual(fresh.path, first.path)
  assert.notEqual(fresh.path, orphan.path)
  await get(fresh, 200)
  await get(orphan, 404)
  await get(first, 404)
  assert.equal(log.rows.size, 3)
  const plain = await post(a, sample(), a)
  assert.equal(plain.status, 200)
  log.unavailable = true
  await get(receipts[3], 200)
  log.unavailable = false
  if (!checkout) {
    const labels = (orphan.options as { metadata: Record<string, string> }).metadata
    delete labels.yls_publication
    log.rows.delete(orphan.path)
    await get(orphan, 404)
  }
  assert.deepEqual(forbidden, [])
  local.assertSingle()
  console.log('Passed private publication and fresh access checks')
}

run().catch(error => { console.error(error); process.exitCode = 1 })
