import { strict as assert } from 'node:assert'
import { mock } from 'node:test'
import { setImmediate as tick } from 'node:timers/promises'
import { readFiles } from '@/lib/assets/library-client'
import { alice, bob, personal, serial } from '../tags/examples'
import { DemoLibrary, file } from './library-examples'

async function run() {
  const { editSelection } = await import('@/lib/assets/library-edits-client')
  const entries: DemoLibrary[] = []
  const sample = () => {
    const db = new DemoLibrary()
    entries.push(db)
    const abort = new AbortController()
    const session = {
      owner: alice, signal: abort.signal, end: () => abort.abort(),
      async token() {
        if (db.owner !== alice) { abort.abort(); throw Error('Session ended') }
        return 'demo-' + alice
      },
    }
    global.fetch = db.fetch
    return { db, session }
  }
  const add = { kind: 'add', id: serial(2), name: 'Blue, green' } as const
  const create = { kind: 'create', name: 'New, green' } as const
  for (const selection of [[], [file(1, bob)], [file(1), file(1)], [file(1), file(3, bob)]]) {
    const { db, session } = sample()
    assert.ok(!(await editSelection(session, selection, create)).verified)
    assert.equal(db.requests.length, 0)
  }
  for (const mode of ['partial', 'unmatched', 'no-files', 'no-tags', 'changed', 'wrong-owner', 'denied', 'exists']) {
    const { db, session } = sample()
    db.mode = mode
    if (mode === 'changed') db.files[0] = file(1, alice, { updated_at: '2026-11-02T14:00:00.000002+00:00' })
    if (mode === 'wrong-owner') db.files[1] = file(2, bob)
    if (mode === 'exists') db.tags.push({ ...personal(4), name: ' NEW, green ' })
    const result = await editSelection(session, [file(1)], create)
    assert.ok(!result.verified)
    assert.equal(result.progress.remaining, 1)
    assert.equal(db.created.length + db.edits.length, 0)
    assert.equal(session.signal.aborted, mode === 'denied')
  }
  for (const bad of [{ id: serial(99) }, { user_id: bob }, { name: 'BLUE, GREEN' }, { name: 'Other' }]) {
    const { db, session } = sample()
    db.tags[1] = { ...db.tags[1], ...bad }
    assert.ok(!(await editSelection(session, [file(1)], add)).verified)
    assert.equal(db.created.length + db.edits.length, 0)
  }
  {
    const { db, session } = sample()
    db.files[2].tags = [' NEW, GREEN ']
    const result = await editSelection(session, [file(1)], create)
    assert.ok(!result.verified, 'An unselected file already has this label')
    assert.equal(db.created.length + db.edits.length, 0)
  }
  for (const mode of ['lost-label', 'changed-label']) {
    const { db, session } = sample()
    db.mode = mode
    const result = await editSelection(session, [file(1)], create)
    assert.ok(!result.verified && result.progress.creation === 'uncertain')
    assert.equal(db.created.length, 1)
    assert.equal(db.edits.length, 0)
  }
  {
    const { db, session } = sample()
    db.files[0].tags = [' BLUE, green ', 'Original']
    const a = await editSelection(session, db.files.slice(), add)
    assert.ok(a.verified)
    assert.deepEqual(a.progress, { saved: 2, unchanged: 1, uncertain: 0, remaining: 0, creation: 'none' })
    assert.deepEqual(db.edits, [serial(2), serial(3)])
    const b = await editSelection(session, a.files.slice(0, 1), create)
    assert.ok(b.verified)
    assert.equal(b.progress.creation, 'confirmed')
    assert.deepEqual(b.files[0].tags, [' BLUE, green ', 'Original', 'New, green'])
    assert.equal(db.created.length, 1)
    const c = await editSelection(session, b.files.slice(0, 1), { ...add, kind: 'remove' })
    assert.ok(c.verified)
    assert.deepEqual(c.files[0].tags, ['Original', 'New, green'])
    const d = await editSelection(session, c.files.slice(0, 1), { kind: 'rename', name: 'File name.pdf' })
    assert.ok(d.verified && d.files[0].filename === 'File name.pdf')
    assert.deepEqual(d.files[0].tags, c.files[0].tags)
    assert.ok(!(await editSelection(session, a.files.slice(0, 1), add)).verified)
    assert.equal(db.edits.length, 5)
  }
  {
    const { db, session } = sample()
    db.mode = 'lost-second'
    const result = await editSelection(session, db.files.slice(), add)
    assert.ok(!result.verified)
    assert.deepEqual(result.progress, { saved: 1, unchanged: 0, uncertain: 1, remaining: 1, creation: 'none' })
    const saved = await readFiles(session)
    assert.deepEqual(saved.map(f => f.tags), [[add.name], [add.name], []])
    assert.deepEqual(db.edits, [serial(1), serial(2)])
  }
  for (const mode of ['wrong-receipt', 'same-revision', 'later', 'conflict']) {
    const { db, session } = sample()
    db.mode = mode
    const result = await editSelection(session, [file(1)], add)
    assert.ok(!result.verified)
    assert.equal(db.edits.length, 1)
  }
  for (const mode of ['late', 'late-tags', 'during-save']) {
    const { db, session } = sample()
    db.mode = mode
    const saving = editSelection(session, db.files.slice(), add)
    await tick()
    assert.ok(db.finish)
    db.owner = bob
    db.finish()
    assert.ok(!(await saving).verified)
    assert.ok(session.signal.aborted)
    assert.equal(db.edits.length, mode === 'during-save' ? 1 : 0)
  }
  {
    const { db, session } = sample()
    let expire: (() => void) | undefined, resume: (() => void) | undefined
    mock.method(globalThis, 'setTimeout', (callback: () => void, ms: number) => {
      assert.equal(ms, 15000)
      expire = callback
    })
    try {
      session.token = async () => {
        await new Promise<void>(resolve => { resume = resolve })
        return 'demo-' + alice
      }
      const result = editSelection(session, [file(1)], create)
      assert.ok(expire && resume)
      expire()
      await tick()
      assert.ok(!(await result).verified)
      resume()
      await tick()
      assert.equal(db.requests.length, 0)
    } finally { mock.restoreAll() }
  }
  for (const db of entries) assert.deepEqual(db.failures, [])
  console.log('Verified library client locally')
}
run().catch(err => { console.error(err); process.exitCode = 1 })
