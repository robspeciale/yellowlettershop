import { strict as assert } from 'node:assert'
import { counters } from '../lib/rate-limit/mock-counter'
import { randomUUID } from 'node:crypto'
import { NextRequest } from 'next/server'
import { imageLimits } from '@/lib/assets/artwork-limits'
import { artworkHeaders as fields, readPermit, uploadReceipt } from '@/lib/assets/artwork-reference'
import { alice, bob } from '../tags/examples'
import { LocalTags } from '../tags/transport'
import { lost, Rehearsal, upload } from './artwork-fixture'

async function run() {
  const local = new Rehearsal()
  const auth = new LocalTags()
  auth.fetch = local.directory.fetch
  await auth.routes()
  const { artworkHandlers } = await import('@/lib/assets/artwork-access')
  const check = await import('@/app/api/assets/private/verify/route')
  const regular = await import('@/app/api/assets/private/route')
  const existing = await import('@/app/api/assets/private/[assetId]/route')
  const old = await import('@/app/api/assets/route')
  const signed = await import('@/app/api/assets/[assetId]/signed-url/route')
  const image = await import('@/app/assets/images/[assetId]/route')
  const { file, bytes } = upload()
  const endpoint = 'https://tags.invalid/api/assets/private'
  const binary = Uint8Array.from(bytes)
  const headers: Record<string, string> = {
    'Content-Type': file.mime, [fields.id]: file.id, [fields.name]: encodeURIComponent(file.name),
    [fields.hash]: file.sha256, 'X-YLS-Viewer': alice,
  }
  const request = (changes: Record<string, string> = {}, body = binary, suffix = '') => new NextRequest(endpoint + suffix, {
    method: 'POST', headers: { ...headers, ...changes }, body,
  })
  const context = (assetId = file.id) => ({ params: Promise.resolve({ assetId }) })
  const address = endpoint + '/' + file.id
  const { limits } = counters()
  const access = () => artworkHandlers({ store: local.store, clock: local.clock, limits })
  const response = async (promise: Promise<Response>, status: number, raw = false) => {
    const result = await promise
    assert.equal(result.status, status)
    assert.equal(result.headers.get('cache-control'), 'private, no-store')
    if (result.ok) assert.equal(result.headers.get('X-YLS-Viewer'), 'matched')
    assert.deepEqual(local.directory.issues, [])
    if (raw) {
      assert.equal(result.headers.get('Content-Type'), file.mime)
      assert.equal(result.headers.get('Content-Length'), String(bytes.length))
      assert.equal(result.headers.get('Content-Disposition'), 'attachment; filename="artwork.png"')
      assert.equal(result.headers.get('X-Content-Type-Options'), 'nosniff')
      assert.equal(result.headers.get('Cross-Origin-Resource-Policy'), 'same-origin')
      assert.deepEqual(new Uint8Array(await result.arrayBuffer()), binary)
      return
    }
    const text = await result.text()
    assert.doesNotMatch(text, /file_url|file_path|internal-|metadata|original_filename|storage\/|https?:\/\//)
    if (!result.ok) {
      for (const value of [alice, bob, file.id, file.name, file.sha256]) assert.ok(!text.includes(value))
    }
    return JSON.parse(text)
  }

  const closed = request()
  for (const operation of [
    () => check.POST(closed), () => regular.POST(closed), () => existing.GET(closed, context()), () => existing.POST(closed, context()),
    () => old.POST(), () => signed.GET(), () => image.GET(),
  ]) await response(operation(), 503)
  assert.equal(closed.bodyUsed, false)
  auth.viewer = null
  await response(access().upload(request()), 401)
  auth.viewer = alice
  await response(access().upload(request({ authorization: 'Bearer invalid' })), 401)
  await response(access().upload(request({ 'X-YLS-Viewer': bob })), 409)
  for (const bad of [
    { [fields.id]: 'wrong' }, { [fields.hash]: '0'.repeat(64) }, { [fields.name]: '%ff' },
    { [fields.name]: '..%2Fother.png' }, { [fields.name]: 'Other.jpg' }, { 'Content-Length': '1' },
    { 'Content-Length': String(imageLimits.bytes + 1) }, { 'Content-Type': 'image/svg+xml' },
    { Origin: 'https://another.invalid' }, { 'Sec-Fetch-Site': 'cross-site' }, { 'Content-Encoding': 'gzip' },
  ] as Record<string,string>[]) await response(access().upload(request(bad)), 400)
  await response(access().upload(request({}, binary, '?bucket=assets')), 400)
  await response(access().upload(request({}, new Uint8Array(0))), 400)
  await response(access().upload(request({}, new Uint8Array(imageLimits.bytes + 1))), 400)
  assert.equal(local.directory.attempts + local.store.creations, 0)

  local.store.afterAccept = lost
  await response(access().upload(request()), 503)
  local.store.afterAccept = undefined
  const saved = uploadReceipt.parse(await response(access().upload(request()), 200))
  assert.equal(saved.file.user_id, alice)
  assert.deepEqual(uploadReceipt.parse(await response(access().upload(request()), 200)), saved)

  const checkId = randomUUID()
  const set = { checkId, originals: [saved.artwork] }
  const verify = (body: unknown, owner = alice) => access().verify(new NextRequest(endpoint + '/verify', {
    method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', 'X-YLS-Viewer': owner },
  }))
  assert.deepEqual(await response(verify(set), 200), set)
  for (const invalid of [
    {}, { ...set, bucket: 'other' }, { ...set, originals: [] }, { ...set, checkId: 1 },
    { ...set, originals: [saved.artwork, saved.artwork] },
    { ...set, originals: Array.from({ length: imageLimits.placements + 1 }, () => ({ ...saved.artwork, id: randomUUID() })) },
  ]) await response(verify(invalid), 400)
  await response(verify({ ...set, originals: [{ ...saved.artwork, sha256: '0'.repeat(64) }] }), 400)
  auth.viewer = null
  await response(verify(set), 401)
  auth.viewer = bob
  await response(verify(set, bob), 400)
  await response(verify(set), 409)
  auth.viewer = alice

  const permit = (body: unknown, hint = alice) => access().permit(new NextRequest(address, {
    method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', 'X-YLS-Viewer': hint },
  }), context())
  const selection = { expected: saved.file }
  await response(permit({ ...selection, team: bob }), 400)
  await response(permit({ expected: { ...saved.file, id: randomUUID() } }), 400)
  const grant = readPermit.parse(await response(permit(selection), 200))
  const get = (hint = alice, extra: Record<string, string> = {}, id = file.id, query = '') => access().read(
    new NextRequest(endpoint + '/' + id + query, { headers: { 'X-YLS-Viewer': hint, [fields.token]: grant.token, ...extra } }),
    context(id),
  )
  await response(get(), 200, true)
  await response(get(alice, { range: 'bytes=0-10' }), 400)
  await response(get(alice, {}, file.id, '?token=ignored'), 400)
  await response(get(alice, { [fields.token]: '' }), 409)
  await response(get(alice, {}, randomUUID()), 409)
  await response(get(bob, { authorization: 'Bearer fictional-b' }), 409)
  auth.viewer = null
  await response(get(), 401)
  auth.viewer = bob
  await response(permit(selection, bob), 409)
  await response(get(), 409)
  await response(get(bob), 409)
  auth.viewer = alice
  local.store.afterRead = () => { auth.viewer = bob }
  await response(get(), 409)
  local.store.afterRead = undefined
  auth.viewer = alice
  local.now = grant.expiresAt
  await response(get(), 409)
  local.assertSingle()
  console.log('Verified private artwork requests locally')
}

run().catch(error => { console.error(error); process.exitCode = 1 })
