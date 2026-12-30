import { strict as assert } from 'node:assert'
import { NextRequest } from 'next/server'
import { register } from 'tsconfig-paths'
import { artworkHeaders as fields } from '@/lib/assets/artwork-reference'
import type { TransferLimits } from '@/lib/rate-limit/private-transfer'
import { Rehearsal, upload } from '../../media/artwork-fixture'
import { alice, bob } from '../../tags/examples'
import { LocalTags } from '../../tags/transport'
import { counters } from './mock-counter'

async function run() {
  const local = new Rehearsal()
  const auth = new LocalTags()
  auth.fetch = local.directory.fetch
  await auth.routes()
  const { artworkHandlers } = await import('@/lib/assets/artwork-access')
  const { file, bytes } = upload()
  function request(owner = alice) {
    return new NextRequest('https://tags.invalid/api/assets/private', {
      method: 'POST', body: Uint8Array.from(bytes),
      headers: {
        'Content-Type': file.mime, [fields.id]: file.id, [fields.name]: encodeURIComponent(file.name),
        [fields.hash]: file.sha256, 'X-YLS-Viewer': owner,
      },
    })
  }
  const { limits, entries } = counters(2)
  const open = (control: TransferLimits) =>
    artworkHandlers({ store: local.store, clock: local.clock, limits: control })
  async function held(control: TransferLimits | null, status: number, owner = alice) {
    const req = request(owner)
    const reply = await (control ? open(control) : artworkHandlers(null)).upload(req)
    assert.equal(reply.status, status)
    assert.equal(reply.headers.get('cache-control'), 'private, no-store')
    assert.equal(req.bodyUsed, false)
    const message = await reply.text()
    for (const value of [alice, bob, file.name, file.id, file.sha256, 'private-counter', 'yls:original']) {
      assert.ok(!message.includes(value))
    }
  }

  await held(null, 503)
  auth.viewer = null
  await held(limits, 401)
  auth.viewer = alice
  await held(limits, 409, bob)
  assert.equal(entries.size, 0)
  await held({ ...limits, increment: async () => 0 }, 503)
  await held({ ...limits, increment: async () => { throw Error('private-counter:' + alice) } }, 503)
  await held({ ...limits, timeoutMs: 10, increment: () => new Promise(() => {}) }, 503)
  await held({ ...limits, increment: async () => { auth.viewer = bob; return 1 } }, 409)
  auth.viewer = alice
  await held({ ...limits, increment: async (...args) => {
    await limits.increment(...args)
    throw Error('Lost after the first count')
  } }, 503)
  assert.equal(local.store.creations + local.directory.attempts, 0)
  assert.equal((await open(limits).upload(request())).status, 200)
  await held({ ...limits }, 429)
  assert.equal(entries.get('yls:original:upload:' + alice), 3)
  local.assertSingle()

  // Exercise the existing RPC adapter with the already isolated SDK.
  register({ baseUrl: process.cwd(), paths: {
    '@/*': ['./*'], 'server-only': ['node_modules/next/dist/compiled/server-only/empty.js'],
  } })
  const client = require.cache[require.resolve('@/utils/supabase/service')]!
  let mode = 0, attempts = 0
  client.exports.createClient = () => ({
    rpc: async (operation: string, args: unknown) => {
      attempts++
      assert.equal(operation, 'increment_rate_limit')
      assert.deepEqual(args, { p_key: 'fictional:' + alice, p_window_seconds: 60 })
      if (mode === 1) throw Error('private-counter')
      if (mode === 2) return { data: 1, error: { detail: alice } }
      if (mode >= 3) return { data: ['1', 0.5, 2 ** 31, null, 0, -1][mode - 3], error: null }
      return { data: 2, error: null }
    },
  })
  const { checkRateLimit } = await import('@/lib/rate-limit')
  const errors: unknown[] = []
  const saved = console.error
  try {
    console.error = (...items) => { errors.push(items) }
    const check = () => checkRateLimit('fictional', alice, 2, 60)
    assert.deepEqual(await check(), { allowed: true, remaining: 0 })
    for (mode = 1; mode <= 8; mode++) {
      assert.deepEqual(await check(), { allowed: false, remaining: 0 })
      const openMode = await checkRateLimit('fictional', alice, 2, 60, 'open')
      assert.deepEqual(openMode, mode < 3
        ? { allowed: true, remaining: 2 }
        : { allowed: false, remaining: 0 })
    }
    assert.equal((await checkRateLimit('fictional', alice, 2, 0)).allowed, false)
    assert.equal(attempts, 17)
    assert.deepEqual(errors, [])
  } finally {
    console.error = saved
  }
  console.log('Verified request holds, account checks and one receipt')
}
run().catch(error => { console.error(error); process.exitCode = 1 })
