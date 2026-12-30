import { strict as assert } from 'node:assert'
import { randomBytes, randomUUID } from 'node:crypto'
import { describe, it } from 'mocha'
import { artworkLifetime, openOriginal, permitOriginal, resolveArtwork, saveOriginal } from '@/lib/assets/private-artwork'
import { ArtworkConflict, objectPath } from '@/lib/assets/artwork-store'
import { ArtworkReview } from '@/lib/assets/artwork-bytes'
import { alice, bob } from '../tags/examples'
import { imageData, malformedImage } from '../designer/image-samples'
import { destination, Rehearsal, upload } from './artwork-fixture'

describe('Private artwork originals', () => {
  it('keeps both original formats and full revisions while withholding internal paths', async () => {
    for (const source of [upload(), upload(await imageData(29, 17, 'jpeg', 6))]) {
      const local = new Rehearsal()
      const { file, bytes } = source
      const stored = await saveOriginal(local.session(), file, bytes)
      assert.equal(stored.file.updated_at, '2026-12-26T08:20:00.123456+00:00')
      assert.equal(stored.file.filename, file.name)
      assert.equal(stored.file.mime_type, file.mime)
      assert.deepEqual(stored.artwork, { id: file.id, sha256: file.sha256 })
      const row = local.directory.rows.get(file.id)!
      assert.equal(row.file_path, objectPath(alice, file.id))
      assert.equal(row.file_url, null)
      assert.equal(row.original_filename, file.name)
      assert.equal(row.team_id, null)
      assert.equal(row.is_public, false)
      assert.equal(row.uploaded_by, alice)
      const permit = await permitOriginal(local.session(), stored.file, local.clock)
      assert.equal(permit.expiresAt, local.now + artworkLifetime)
      assert.doesNotMatch(JSON.stringify({ stored, permit }), /file_path|file_url|metadata|original_filename|private-artwork|v1\//)
      for (const result of [await openOriginal(local.session(), file.id, permit.token, local.clock),
        await resolveArtwork(local.session(), stored.artwork)]) {
        assert.equal(result.mime, file.mime)
        assert.deepEqual(Buffer.from(result.bytes), Buffer.from(bytes))
      }
      local.assertSingle()
    }
  })

  it('rejects invalid content, mixed identities, names and MIME before touching storage', async () => {
    const local = new Rehearsal()
    const { file, bytes } = upload()
    for (const change of [{ path: 'other' }, { is_public: true }, { owner: bob }, { team_id: bob },
      { sha256: '0'.repeat(64) }, { name: 'bad/name.png' }, { name: 'a.txt' }, { name: '.png' },
      { name: 'nul.png' }, { id: 'unknown' }, { mime: 'image/gif' }, { size: 0 }, { size: bytes.length + 1 },
      { mime: 'image/jpeg', name: 'sample.jpeg' }]) {
      await assert.rejects(saveOriginal(local.session(), { ...file, ...change }, bytes), ArtworkReview)
    }
    const bad = upload(malformedImage)
    await assert.rejects(saveOriginal(local.session(), bad.file, bad.bytes), ArtworkReview)
    assert.equal(local.store.creations + local.store.reads + local.directory.attempts, 0)
  })

  it('refuses unknown storage, the public avatar bucket and missing access guarantees', async () => {
    const local = new Rehearsal()
    const { file, bytes } = upload()
    for (const status of [null, {}, { ...destination, public: true }, { ...destination, serverOnly: false },
      { ...destination, bucket: 'assets' }, { ...destination, public: 'false' }, { ...destination, createOnly: false }]) {
      local.store.status = status
      await assert.rejects(saveOriginal(local.session(), file, bytes))
    }
    assert.equal(local.store.creations + local.store.reads + local.directory.attempts, 0)
  })

  it('requires the exact viewer, record and current permission before opening any bytes', async () => {
    const local = new Rehearsal()
    const { file, bytes } = upload()
    const stored = await saveOriginal(local.session(), file, bytes)
    const permit = await permitOriginal(local.session(), stored.file, local.clock)
    const reads = local.store.reads
    const open = () => openOriginal(local.session(), file.id, permit.token, local.clock)
    local.viewer = null
    await assert.rejects(open())
    local.viewer = bob
    await assert.rejects(openOriginal(local.session(bob), file.id, permit.token, local.clock))
    await assert.rejects(permitOriginal(local.session(bob), stored.file, local.clock))
    await assert.rejects(resolveArtwork(local.session(bob), stored.artwork))
    local.viewer = alice
    await assert.rejects(openOriginal(local.session(), randomUUID(), permit.token, local.clock))
    await assert.rejects(resolveArtwork(local.session(), { ...stored.artwork, sha256: '1'.repeat(64) }))
    for (const token of [' ', permit.token + '0', permit.token.slice(0, -2) + 'xy',
      String(local.now + 1) + '.' + permit.token.split('.')[1]]) {
      await assert.rejects(openOriginal(local.session(), file.id, token, local.clock), ArtworkConflict)
    }
    const other = { ...local.clock, secret: randomBytes(32) }
    await assert.rejects(openOriginal(local.session(), file.id, permit.token, other), ArtworkConflict)
    const row = local.directory.rows.get(file.id)!
    for (const changed of [{ is_public: true }, { uploaded_by: bob }, { team_id: bob }, { user_id: bob }, { file_url: 'public' },
      { original_filename: 'Changed.png' }, { file_path: objectPath(bob, file.id) }, { file_size: 9 }, { file_type: 'other' },
      { metadata: {} }, { updated_at: '2026-12-26T08:20:00.123457+00:00' }]) {
      local.directory.rows.set(file.id, { ...row, ...changed })
      await assert.rejects(open())
      await assert.rejects(permitOriginal(local.session(), stored.file, local.clock))
    }
    local.directory.rows.set(file.id, row)
    assert.equal(local.store.reads, reads)
    local.store.afterRead = () => { local.viewer = bob }
    await assert.rejects(open())
    local.viewer = alice
    local.store.afterRead = () => { row.is_public = true }
    await assert.rejects(open())
    row.is_public = false
    local.store.afterRead = () => { local.store.status = { ...destination, public: true } }
    await assert.rejects(open())
    local.assertSingle()
  })

  it('rechecks the owner and time after receipt lookup before fetching private bytes', async () => {
    for (const change of ['owner','expiry','store','row']) {
      const local = new Rehearsal()
      const { file, bytes } = upload()
      const saved = await saveOriginal(local.session(), file, bytes)
      const permit = await permitOriginal(local.session(), saved.file, local.clock)
      const reads = local.store.reads
      const lookup = local.store.receipt.bind(local.store)
      local.store.receipt = async path => {
        const receipt = await lookup(path)
        if (change === 'owner') local.viewer = bob
        if (change === 'row') local.directory.rows.get(file.id)!.is_public = true
        if (change === 'expiry') local.now = permit.expiresAt
        if (change === 'store') local.store.status = { ...destination, public: true }
        return receipt
      }
      await assert.rejects(openOriginal(local.session(), file.id, permit.token, local.clock))
      assert.equal(local.store.reads, reads, change)
    }
  })

  it('expires a read even while it is in flight and rejects clock rollback', async () => {
    const local = new Rehearsal()
    const { file, bytes } = upload()
    const saved = await saveOriginal(local.session(), file, bytes)
    const permit = await permitOriginal(local.session(), saved.file, local.clock)
    const read = () => openOriginal(local.session(), file.id, permit.token, local.clock)
    local.now--
    await assert.rejects(read(), ArtworkConflict)
    local.now = permit.expiresAt - 1
    assert.equal((await read()).bytes.length, bytes.length)
    local.store.afterRead = () => { local.now++ }
    await assert.rejects(read(), ArtworkConflict)
    const reads = local.store.reads
    await assert.rejects(read(), ArtworkConflict)
    assert.equal(local.store.reads, reads)
    const fresh = await permitOriginal(local.session(), saved.file, local.clock)
    assert.notEqual(fresh.token, permit.token)
    await openOriginal(local.session(), file.id, fresh.token, local.clock)
  })
})
