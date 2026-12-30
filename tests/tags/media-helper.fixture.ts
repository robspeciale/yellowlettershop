import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { mock } from 'node:test'
import { setImmediate as nextTurn } from 'node:timers/promises'
import type { PersonalTag } from '@/lib/tags/contract'

async function run() {
  const owner = randomUUID(), other = randomUUID()
  let viewer: string | null = owner
  let mode = '', writes = 0, reads = 0, unexpected = 0
  let data: PersonalTag[] = []
  const file = require.resolve('@/utils/supabase/client')
  const auth = {
    getUser: async () => ({ data: { user: viewer && { id: viewer } } }),
    getSession: async () => ({ data: { session: viewer && { user: { id: viewer }, access_token: 'example' } } }),
  }
  require.cache[file] = { id: file, filename: file, loaded: true,
    exports: { createClient: () => ({ auth }) } } as NodeModule
  global.fetch = async (path, init) => {
    const headers = new Headers(init?.headers)
    if (viewer !== owner || headers.get('X-YLS-Viewer') !== owner ||
        headers.get('Authorization') !== 'Bearer example' || init?.mode !== 'same-origin' ||
        init.cache !== 'no-store' || init.redirect !== 'error' || !init.signal) {
      unexpected++
      throw Error('Unplanned owner')
    }
    const matched = { 'X-YLS-Viewer': 'matched' }
    if (path === '/api/tags?userId=' + owner && !init.method) {
      reads++
      if (mode === 'interrupted') throw Error('Read interrupted')
      if (mode === 'switch') viewer = other
      if (mode === 'bad') return Response.json({ tags: [] }, { status: 503 })
      if (mode === 'denied') return Response.json({}, { status: 403 })
      const tags = mode === 'wrong' ? data.map(tag => ({ ...tag, user_id: other })) : data
      return Response.json({ tags }, { headers: mode === 'unmatched' ? {} : matched })
    }
    if (path === '/api/tags' && init.method === 'POST') {
      writes++
      const body = JSON.parse(String(init.body))
      if (body.user_id || body.visibility !== 'private' || body.is_system || !body.name) unexpected++
      const tag = { ...body, id: randomUUID(), user_id: owner, is_system: false, created_at: null }
      if (mode !== 'unsaved') data.push(tag)
      if (mode === 'lost') throw Error('No receipt')
      if (mode === 'stale') data = data.slice(-1)
      if (mode === 'switched') viewer = other
      return Response.json({ tag: mode === 'receipt' ? { ...tag, user_id: other } : tag },
        { status: 201, headers: matched })
    }
    unexpected++
    throw Error('Unknown request')
  }
  const { ensureTagsExist, ensureTagExists } = await import('@/lib/tag-manager/tag-utils')
  for (viewer of [null, other]) assert.equal(await ensureTagExists('Existing', owner), false)
  viewer = owner
  assert.equal(await ensureTagsExist(['Fictional', '  '], owner), false)
  assert.equal(reads + writes, 0)
  assert.ok(await ensureTagsExist(['Existing', ' Second ', 'existing', 'Second'], owner))
  assert.equal(writes, 2)
  assert.equal(reads, 3)
  assert.ok(await ensureTagExists('Existing', owner))
  for (mode of ['denied', 'unmatched', 'wrong', 'bad', 'interrupted', 'switch']) {
    assert.equal(await ensureTagExists('Next', owner), false, mode)
    viewer = owner
  }
  mode = ''
  data.push({ ...data[0], id: randomUUID() })
  assert.equal(await ensureTagExists('Existing', owner), false)
  data.pop()
  assert.equal(writes, 2)
  for (mode of ['unsaved', 'lost', 'receipt', 'switched']) {
    const count: number = writes
    assert.equal(await ensureTagsExist(['New ' + mode, 'Must not continue'], owner), false, mode)
    viewer = owner
    assert.equal(writes, count + 1)
  }
  const prior = writes
  mode = ''
  assert.ok(await ensureTagExists('New lost', owner))
  assert.equal(writes, prior)
  mode = 'stale'
  assert.equal(await ensureTagsExist(['Existing', 'Final'], owner), false)

  // Stall the initial owner lookup, either side of a read, and either side
  // of the first write. Resolve the auth call only after checking the timeout.
  mode = ''
  for (const point of [0, 1, 2, 3, 4]) {
    const initialReads: number = reads, initialWrites: number = writes
    let expire: (() => void) | undefined, release: (() => void) | undefined
    let step = 0, result: boolean | undefined
    const wait = () => new Promise<void>(resolve => { release = resolve })
    const { getUser, getSession } = auth
    mock.method(globalThis, 'setTimeout', (callback: () => void, ms: number) => {
      assert.equal(ms, 15000)
      expire = callback
    })
    try {
      auth.getUser = async () => {
        if (point === 0) await wait()
        return getUser()
      }
      auth.getSession = async () => {
        if (++step === point) await wait()
        return getSession()
      }
      const pending = ensureTagsExist(['Stall ' + point, 'Never create'], owner)
        .then(value => { result = value })
      await nextTurn()
      assert.ok(expire && release)
      assert.equal(result, undefined)
      expire()
      await nextTurn()
      assert.equal(result, false, 'Unresolved at auth step ' + point)
      release()
      await pending
      await nextTurn()
      assert.equal(reads, initialReads + Number(point >= 2))
      assert.equal(writes, initialWrites + Number(point === 4))
    } finally {
      auth.getUser = getUser
      auth.getSession = getSession
      mock.restoreAll()
    }
  }
  const afterTimeout = writes
  assert.ok(await ensureTagExists('Stall 4', owner))
  assert.equal(writes, afterTimeout)
  assert.equal(unexpected, 0)
  console.log('Verified tag media helper locally')
}
run().catch(error => { console.error(error); process.exitCode = 1 })
