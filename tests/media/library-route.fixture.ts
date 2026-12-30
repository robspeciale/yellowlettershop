import { strict as assert } from 'node:assert'
import { alice, bob, serial } from '../tags/examples'
import { tag, LostReply } from '../tags/transport'
import { file } from './library-examples'
import { FileTransport, record } from './library-transport'

async function run() {
  const local = new FileTransport()
  const check = await local.routes()
  const db = local.db
  for (const action of ['list', 'stats', 'edit'] as const) {
    db.viewer = null
    await check(action, 401)
    db.viewer = alice
    await check(action, 401, { authorization: 'Bearer invalid' })
    await check(action, 409, { hint: bob })
    await check(action, 409, { hint: null })
    await check(action, 400, { query: '?teamId=' + bob })
    await check(action, 400, { query: '?isPublic=true' })
  }
  const expected = file(1)
  const add = { kind: 'add', id: serial(3), name: 'Local, print' }
  const rename = { kind: 'rename', name: 'Reviewed.pdf' }
  const edit = { expected, change: add }
  for (const body of ['{', { id: expected.id, tags: ['sensitive'] }, { ...edit, metadata: {} },
    { ...edit, expected: { ...expected, file_path: 'sensitive' } }, { ...edit, change: { ...add, clear: true } },
    ...['', ' ', 'CON', 'abc/', '../sensitive.pdf', 'a'.repeat(256)].map(name =>
      ({ expected, change: { ...rename, name } }))]) await check('edit', 400, { body })
  await check('edit', 409, { body: { ...edit, expected: file(1, bob) } })
  assert.equal(local.calls.length, 0)
  assert.deepEqual(await check('list', 200), { files: [], count: 0 })
  local.files = [record(2, bob), { ...record(3), team_id: bob }, { ...record(4), uploaded_by: bob },
    { ...record(5, bob), is_public: true }, { ...record(6), is_public: true }, record(1)]
  assert.deepEqual(await check('list', 200), { files: [expected], count: 1 })
  assert.deepEqual(await check('stats', 200), { bytes: 17, count: 1 })
  assert.deepEqual(await check('list', 200, { hint: bob, authorization: 'Bearer fictional-b' }),
    { files: [file(2, bob)], count: 1 })
  await check('edit', 409, { body: edit, authorization: 'Bearer fictional-b' })
  for (const n of [2, 3, 4, 5, 6, 7]) await check('edit', 409, { body: { ...edit, expected: file(n) } })
  for (const row of [{ uploaded_by: bob }, { user_id: bob }, { is_public: true }, { file_size: -1 },
    { tags: ['ok', null] }, { tags: [42] }, { tags: [' '] }, { team_id: bob }, { updated_at: null },
    { file_path: 'sensitive' }, { tags: undefined }]) {
    local.page = page => { Object.assign(page.rows[0], row) }
    await check('list', 503)
  }
  local.page = undefined
  const original = local.files
  local.files = Array.from({ length: 1001 }, (_, index) => record(1001 - index))
  const large = await check('list', 200)
  assert.equal(large.count, 1001)
  assert.deepEqual(large.files[1000], file(1001))
  assert.deepEqual(local.calls.slice(-2).map(p => Number(p.get('offset'))), [0, 1000])
  for (const invalid of ['lost', 'total', 'repeat', 'short', 'missing']) {
    local.page = page => {
      if (!page.start) return
      if (invalid === 'lost') return Response.json({}, { status: 400 })
      if (invalid === 'total') page.total = 1000
      if (invalid === 'repeat') page.rows[0].id = serial(1)
      if (invalid === 'short') page.rows = []
      if (invalid === 'missing') page.total = null
    }
    await check('list', 503)
    await check('stats', 503)
  }
  local.files = original
  local.page = undefined

  // Missing, ambiguous, changed and borrowed tags never cause a write.
  const label = tag(3, alice, { name: add.name })
  for (const rows of [[], [tag(3, bob)], [tag(3)], [tag(4, alice, { name: add.name })],
    [label, tag(4, alice, { name: ' LOCAL, print ' })]]) {
    db.tags = rows
    await check('edit', 409, { body: edit })
  }
  db.tags = [label]
  for (const row of [{ filename: 'Other.pdf' }, { tags: ['legacy'] }, { updated_at: '2026-11-02T14:00:00.000002+00:00' }]) {
    await check('edit', 409, { body: { ...edit, expected: { ...expected, ...row } } })
  }
  await check('edit', 409, { body: { expected, change: { ...rename, name: 'Reviewed.jpg' } } })
  assert.equal(local.writes.length, 0)
  const created = (await check('edit', 200, { body: edit })).file
  assert.deepEqual(created, { ...expected, tags: [add.name], updated_at: '2026-11-02T14:00:00.000002+00:00' })
  assert.deepEqual(local.writes[0].body, { metadata: { tags: [add.name], private: { note: 'internal-fiction', sample: [null, 7] } } })
  await check('edit', 409, { body: { expected, change: rename } })
  await check('edit', 200, { body: { expected: created, change: add } })
  assert.equal(local.writes.length, 1)
  const renamed = (await check('edit', 200, { body: { expected: created, change: rename } })).file
  assert.deepEqual(local.writes[1].body, { filename: rename.name })
  const removed = (await check('edit', 200, { body: { expected: renamed, change: { ...add, kind: 'remove' } } })).file
  assert.deepEqual(removed.tags, [])
  assert.deepEqual((await check('list', 200)).files, [removed])
  local.before = row => { row.updated_at = '2026-11-03T11:11:11Z' }
  await check('edit', 409, { body: { expected: removed, change: add } })
  local.before = undefined
  assert.deepEqual((await check('list', 200)).files[0].tags, [])

  for (const issue of ['lost', 'tags', 'raw', 'owner', 'version', 'later', 'identity']) {
    local.files = [record(1)]
    db.tags = [label]
    local.after = result => {
      if (issue === 'lost') throw new LostReply()
      if (issue === 'tags') result.metadata = { tags: [] }
      if (issue === 'raw') result.metadata = { tags: [add.name] }
      if (issue === 'owner') result.uploaded_by = bob
      if (issue === 'version') result.updated_at = expected.updated_at
      if (issue === 'later') local.files[0].filename = 'Newer.pdf'
      if (issue === 'identity') db.tags = []
    }
    await check('edit', 409, { body: edit })
    const count: number = local.writes.length
    await check('edit', 409, { body: edit })
    assert.equal(local.writes.length, count)
  }
  const root = await import('@/app/api/assets/route')
  const guarded = [
    root.POST, root.DELETE, (await import('@/app/api/assets/[assetId]/signed-url/route')).GET,
    (await import('@/app/api/assets/[assetId]/usage/route')).POST,
    (await import('@/app/api/assets/bulk-download/route')).POST,
    (await import('@/app/api/share-links/route')).POST, (await import('@/app/api/share/[token]/route')).GET,
    (await import('@/app/assets/images/[assetId]/route')).GET,
  ]
  const calls = local.calls.length + db.calls.length
  for (const handler of guarded) {
    const response = await handler()
    assert.equal(response.status, 503)
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
    assert.equal(response.headers.get('location'), null)
  }
  assert.equal(local.calls.length + db.calls.length, calls)
  console.log('Verified library route locally')
}

run().catch(error => { console.error(error); process.exitCode = 1 })
