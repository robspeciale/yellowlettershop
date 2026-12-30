import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import { openOriginal, permitOriginal, resolveArtwork, saveOriginal } from '@/lib/assets/private-artwork'
import { ArtworkConflict, objectPath } from '@/lib/assets/artwork-store'
import { imageData } from '../designer/image-samples'
import { alice } from '../tags/examples'
import { lost, Rehearsal, upload } from './artwork-fixture'

describe('Recovering one private upload', () => {
  it('recovers the same file after interruption at each durable boundary', async () => {
    for (const stage of ['original', 'index', 'indexed', 'receipt']) {
      const local = new Rehearsal()
      const { file, bytes } = upload()
      if (stage === 'original') local.store.afterCreate = lost
      if (stage === 'index') local.directory.beforeInsert = lost
      if (stage === 'indexed') local.directory.afterInsert = lost
      if (stage === 'receipt') local.store.afterAccept = lost
      await assert.rejects(saveOriginal(local.session(), file, bytes))
      assert.equal(local.store.creations, 1)
      assert.equal(local.directory.writes, stage === 'original' || stage === 'index' ? 0 : 1)
      assert.equal(local.store.acceptances, stage === 'receipt' ? 1 : 0)
      const next = new Rehearsal()
      next.directory.rows = structuredClone(local.directory.rows)
      next.store.objects = structuredClone(local.store.objects)
      next.store.receipts = structuredClone(local.store.receipts)
      if (stage !== 'receipt') {
        await assert.rejects(resolveArtwork(next.session(), { id: file.id, sha256: file.sha256 }))
      }
      const saved = await saveOriginal(next.session(), file, bytes)
      assert.deepEqual(await saveOriginal(next.session(), file, bytes), saved)
      assert.equal(local.store.creations + next.store.creations, 1)
      assert.equal(local.directory.writes + next.directory.writes, 1)
      assert.equal(local.store.acceptances + next.store.acceptances, 1)
      assert.deepEqual([...local.directory.issues, ...next.directory.issues], [])
      assert.equal(saved.file.id, file.id)
    }
  })

  it('resolves identical races once and rejects a different original for a used operation', async () => {
    for (const type of ['same', 'different bytes', 'different name']) {
      const local = new Rehearsal()
      const a = upload()
      const b = type === 'different bytes' ? upload(await imageData(9, 8), a.file.id)
        : { file: { ...a.file, name: type === 'same' ? a.file.name : 'Another.png' }, bytes: a.bytes }
      const results = await Promise.allSettled([a, b].map(item => saveOriginal(local.session(), item.file, item.bytes)))
      assert.equal(results.filter(result => result.status === 'fulfilled').length, type === 'same' ? 2 : 1)
      for (const [index, result] of results.entries()) {
        const input = index ? b : a
        if (result.status === 'rejected') {
          assert.ok(result.reason instanceof ArtworkConflict)
          await assert.rejects(saveOriginal(local.session(), input.file, input.bytes), ArtworkConflict)
          continue
        }
        assert.equal(result.value.artwork.sha256, input.file.sha256)
        assert.equal(result.value.file.filename, input.file.name)
        const actual = await resolveArtwork(local.session(), result.value.artwork)
        assert.deepEqual(Buffer.from(actual.bytes), Buffer.from(input.bytes))
      }
      local.assertSingle()
    }
  })

  it('recovers when a peer finishes between the first directory read and the receipt check', async () => {
    const local = new Rehearsal()
    const { file, bytes } = upload()
    const save = () => saveOriginal(local.session(), file, bytes)
    const lookup = local.store.receipt.bind(local.store)
    let signal!: () => void, resume!: () => void
    const paused = new Promise<void>(resolve => { signal = resolve })
    const returned = new Promise<void>(resolve => { resume = resolve })
    local.store.receipt = async path => {
      local.store.receipt = lookup
      signal()
      await returned
      return lookup(path)
    }
    const first = save()
    await paused
    const completed = await save()
    resume()
    assert.deepEqual(await first, completed)
    assert.equal(local.directory.attempts, 1)
    local.assertSingle()
  })

  it('preserves later labels and display names without issuing a stale permit', async () => {
    const local = new Rehearsal()
    const { file, bytes } = upload()
    const stored = await saveOriginal(local.session(), file, bytes)
    const permit = await permitOriginal(local.session(), stored.file, local.clock)
    const row = local.directory.rows.get(file.id)!
    row.filename = 'Revised display.png'
    row.updated_at = '2026-12-26T08:20:00.123457+00:00'
    const tags = ['A, B', 'West']
    Object.assign(row.metadata as object, { tags, private: { name: 'untouched' } })
    const before = structuredClone(row)
    const replay = await saveOriginal(local.session(), file, bytes)
    assert.equal(replay.file.filename, row.filename)
    assert.deepEqual(replay.file.tags, tags)
    assert.deepEqual(replay.artwork, stored.artwork)
    assert.deepEqual(row, before)
    await assert.rejects(openOriginal(local.session(), file.id, permit.token, local.clock), ArtworkConflict)
    await assert.rejects(permitOriginal(local.session(), stored.file, local.clock), ArtworkConflict)
    await resolveArtwork(local.session(), stored.artwork)
    local.assertSingle()
  })

  it('holds a missing accepted record or object and detects altered originals and receipts', async () => {
    for (const problem of ['lost row', 'lost original', 'changed original', 'replaced row', 'receipt', 'unreadable store']) {
      const local = new Rehearsal()
      const { file, bytes } = upload()
      const saved = await saveOriginal(local.session(), file, bytes)
      const path = objectPath(alice, file.id)
      if (problem === 'lost row') local.directory.rows.clear()
      if (problem === 'lost original') local.store.objects.clear()
      if (problem === 'changed original') local.store.objects.get(path)!.bytes[7] ^= 1
      if (problem === 'replaced row') local.directory.rows.get(file.id)!.created_at = '2026-12-26T08:20:00.123455+00:00'
      if (problem === 'receipt') local.store.receipts.get(path)!.file.sha256 = '0'.repeat(64)
      if (problem === 'unreadable store') local.store.receipt = lost
      const previous = structuredClone([local.directory.rows, local.store.objects, local.store.receipts])
      await assert.rejects(resolveArtwork(local.session(), saved.artwork))
      await assert.rejects(saveOriginal(local.session(), file, bytes))
      assert.deepEqual([local.directory.rows, local.store.objects, local.store.receipts], previous)
      assert.equal(local.store.creations, 1)
      assert.equal(local.store.acceptances, 1)
      assert.equal(local.directory.attempts, 1)
    }
  })

  it('requires verified absence before creating a file or index', async () => {
    for (const failure of ['missing response', 'object response', 'second receipt']) {
      const local = new Rehearsal()
      const { file, bytes } = upload()
      const unknown = undefined as unknown as null
      if (failure === 'object response') local.store.original = async () => unknown
      else local.store.receipt = async () => failure === 'second receipt' && !local.store.creations ? null : unknown
      await assert.rejects(saveOriginal(local.session(), file, bytes))
      assert.equal(local.directory.attempts + local.store.acceptances, 0)
      assert.equal(local.store.creations, failure === 'second receipt' ? 1 : 0)
    }
  })

  it('checks for sign-out between the receipt lookup and the index write', async () => {
    const local = new Rehearsal()
    const { file, bytes } = upload()
    const lookup = local.store.receipt.bind(local.store)
    local.store.receipt = async path => {
      if (local.store.creations) local.viewer = null
      return lookup(path)
    }
    await assert.rejects(saveOriginal(local.session(), file, bytes))
    assert.equal(local.store.creations, 1)
    assert.equal(local.directory.attempts + local.store.acceptances, 0)
    local.viewer = alice
    local.store.receipt = lookup
    await saveOriginal(local.session(), file, bytes)
    local.assertSingle()
  })

  it('holds incomplete or duplicate directory results before writing an original', async () => {
    for (const value of [null, [], [{}, {}]]) {
      const local = new Rehearsal()
      const { file, bytes } = upload()
      local.directory.onRead = () => Response.json(value, { headers: { 'Content-Range': '0-0/1' } })
      await assert.rejects(saveOriginal(local.session(), file, bytes))
      assert.equal(local.store.creations + local.directory.attempts, 0)
    }
  })
})
