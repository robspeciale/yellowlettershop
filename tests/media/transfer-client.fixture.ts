import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { transferClient } from '@/lib/assets/artwork-client'
import { artworkLifetime } from '@/lib/assets/artwork-reference'
import { UploadHold } from '@/lib/assets/upload-recovery'
import { alice, bob } from '../tags/examples'
import { imageData } from '../designer/image-samples'
import { selected, sessionFor, TransferTest } from './transfer-examples'

async function interruptedCases() {
  // A recognized image header alone cannot prove the server can decode it.
  const db = new TransferTest()
  await db.start()
  const { local, storage } = db
  const client = transferClient(db, local.clock.now)
  const session = sessionFor(local)
  const file = selected()
  const broken = new File([file.slice(0, 12)], file.name, { type: file.type })
  await assert.rejects(client.save(session, broken), (e: unknown) => e instanceof UploadHold && e.reason === 'invalid')
  assert.equal(storage.values.size, 0)
  assert.equal(local.store.creations, 0)
  await client.save(session, file)
  local.assertSingle()
  db.verify()
}

async function uncertain() {
  const db = new TransferTest()
  await db.start()
  const { local, storage, operations } = db
  const client = transferClient(db, local.clock.now)
  const session = sessionFor(local)
  const file = selected()
  const locked = transferClient({ ...db, storage: {
    getItem: () => { throw Error('Disabled') },
    setItem: () => assert.fail('No storage'), removeItem: () => assert.fail('No storage'),
  } }, local.clock.now)
  await assert.rejects(locked.save(session, file), UploadHold)
  assert.equal(operations.length, 0)
  db.after = async (step, reply) => {
    if (step === 'read') throw Error('Late read interrupted')
    return reply
  }
  await assert.rejects(client.save(session, file))
  const pending = [...storage.values.entries()]
  assert.equal(pending.length, 1)
  local.assertSingle()
  // Even a later definite rejection covers only that request.
  for (const marker of ['', randomUUID(), operations[0]]) {
    db.after = (step, reply) => {
      if (step !== 'upload') return reply
      const headers = new Headers(reply.headers)
      if (marker) headers.set('X-YLS-Rejected-Upload', marker)
      return Response.json({}, { status: 400, headers })
    }
    await assert.rejects(client.save(session, file))
    assert.deepEqual([...storage.values.entries()], pending)
    local.assertSingle()
  }
  db.after = undefined
  const recovered = await client.save(session, file)
  assert.equal(recovered.recovered, true)
  assert.equal(new Set(operations).size, 1)
  assert.equal(storage.values.size, 0)
  local.assertSingle()
  // A new upload with an unrecognized error cannot be assumed absent.
  db.after = (step, reply) => step === 'upload'
    ? Response.json({}, { status: 400, headers: reply.headers }) : reply
  await assert.rejects(client.save(session, file, 'Second.png'))
  assert.equal(storage.values.size, 1)
  assert.equal(local.store.creations, 2)
  db.verify()
}

async function overlaps() {
  const db = new TransferTest()
  await db.start()
  const { local, storage } = db
  const client = transferClient(db, local.clock.now)
  const primary = sessionFor(local)
  const secondary = sessionFor(local)
  let unlock!: () => void
  const waiting = new Promise<void>(resolve => { unlock = resolve })
  const delayed = { ...secondary, token: async () => { await waiting; return secondary.token(secondary.signal) } }
  const file = selected()
  const first = client.save(primary, file)
  const second = assert.rejects(client.save(delayed, file), UploadHold)
  await first
  unlock()
  await second
  local.assertSingle()
  assert.equal(storage.values.size, 0)
  db.verify()
}

async function stopped() {
  const db = new TransferTest()
  await db.start()
  const { local, storage, operations } = db
  const client = transferClient(db, local.clock.now)
  const prior = sessionFor(local)
  let release!: () => void, committed!: () => void
  const saved = new Promise<void>(resolve => { committed = resolve })
  const lost = new Promise<void>(resolve => { release = resolve })
  db.after = async (step, response) => {
    if (step === 'upload') { committed(); await lost }
    return response
  }
  const file = selected()
  const task = client.save(prior, file)
  await saved
  prior.end()
  await assert.rejects(task)
  db.after = undefined
  assert.equal(storage.values.size, 1)
  const recovered = await client.save(sessionFor(local), file)
  assert.equal(recovered.recovered, true)
  assert.deepEqual(operations, [operations[0], operations[0]])
  local.assertSingle()
  assert.equal(storage.values.size, 0)
  release()
  await new Promise(resolve => setImmediate(resolve))
  local.assertSingle()
  db.verify()
}

async function run() {
  await interruptedCases()
  await overlaps()
  await uncertain()
  await stopped()
  const db = new TransferTest()
  await db.start()
  const { local, storage, requests, operations } = db
  const connect = () => transferClient(db, local.clock.now)
  const client = connect()
  const session = sessionFor(local)
  const file = selected()
  const png = await imageData(11, 12)
  const jpeg = await imageData(13, 24, 'jpeg', 6)
  for (const [bad, name] of [
    [file, 'traversal/name.png'], [file, 'another.jpg'], [file, ' leading.png'],
    [new File(['fictional'], 'x.png', { type: 'image/png' }), 'x.png'],
    [new File([file], 'x.svg', { type: 'image/svg+xml' }), 'x.svg'],
    [new File([], 'empty.png', { type: 'image/png' }), 'empty.png'],
  ] as const) await assert.rejects(client.save(session, bad, name))
  assert.equal(requests.length, 0)
  assert.equal(storage.values.size, 0)

  // Drop only the browser response after all server writes committed.
  db.after = async (step, response) => {
    if (step === 'upload') throw Error('Interrupted')
    return response
  }
  await assert.rejects(client.save(session, file))
  db.after = undefined
  assert.deepEqual(requests, ['upload'])
  local.assertSingle()
  const [key, marker] = [...storage.values][0]
  const serialized = key + marker
  for (const forbidden of [alice, file.name, 'demo-', 'image/png', 'file_path', 'http:', 'base64', 'token']) {
    assert.ok(!serialized.includes(forbidden))
  }
  assert.match(key, /^yls\.upload\.v1\.[0-9a-f]{64}$/)
  assert.deepEqual(Object.keys(JSON.parse(marker)).sort(), ['id', 'match', 'version'])
  assert.equal(JSON.parse(marker).id, operations[0])

  // A new script instance cannot replace the pending file with namesakes.
  await assert.rejects(connect().save(session, selected(png, file.name)), UploadHold)
  storage.setItem(key, '{')
  await assert.rejects(connect().save(session, file))
  assert.equal(storage.getItem(key), '{')
  storage.setItem(key, marker)
  assert.equal(operations.length, 1)
  const row = local.directory.rows.get(operations[0])!
  row.filename = 'Retitled.png'
  const recovered = await connect().save(sessionFor(local), selected())
  assert.equal(recovered.recovered, true)
  assert.equal(recovered.file.filename, row.filename)
  assert.equal(recovered.artwork.id, operations[0])
  assert.deepEqual(operations, [operations[0], operations[0]])
  assert.equal(storage.values.size, 0)
  local.assertSingle()
  assert.deepEqual(requests.slice(-3), ['upload', 'permit', 'read'])
  const read = () => client.read(session, recovered.file, recovered.artwork)
  const opened = await read()
  assert.equal(opened.expiresAt - opened.issued, artworkLifetime)
  assert.deepEqual(Object.keys(opened).sort(), ['artwork', 'blob', 'expiresAt', 'issued'])
  assert.deepEqual(await opened.blob.arrayBuffer(), await file.arrayBuffer())
  local.now = opened.expiresAt - 1
  client.check(opened)
  local.now++
  assert.throws(() => client.check(opened))
  local.now = opened.issued - 1
  assert.throws(() => client.check(opened))
  local.now = opened.issued + 1000
  const prior = requests.length
  await assert.rejects(client.read(session, { ...recovered.file, user_id: bob }))
  await assert.rejects(client.read(session, recovered.file, { ...recovered.artwork, id: randomUUID() }))
  assert.equal(prior, requests.length)
  await assert.rejects(client.read(session, recovered.file, { ...recovered.artwork, sha256: '1'.repeat(64) }))
  assert.equal(requests.at(-1), 'permit')
  row.is_public = true
  await assert.rejects(read())
  row.is_public = false
  local.viewer = bob
  await assert.rejects(client.read(sessionFor(local, bob), { ...recovered.file, user_id: bob }))
  await assert.rejects(read())
  local.viewer = alice
  assert.equal(session.signal.aborted, true)

  const active = sessionFor(local)
  for (const kind of ['wrong', 'truncated', 'extra', 'mime', 'origin', 'stale', 'expired', 'clock', 'empty']) {
    db.after = async (step, reply) => {
      if (step === 'permit' && kind === 'clock') {
        local.now += artworkLifetime
        return reply
      }
      if (step !== 'read') return reply
      const headers = new Headers(reply.headers)
      let bytes = new Uint8Array(await reply.arrayBuffer())
      if (kind === 'wrong') bytes[4] ^= 1
      if (kind === 'truncated') bytes = bytes.slice(0, -1)
      if (kind === 'extra') bytes = Uint8Array.from([...bytes, 0])
      if (kind === 'mime') headers.set('content-type', 'image/jpeg')
      if (kind === 'origin') headers.delete('x-yls-viewer')
      if (kind === 'stale') headers.set('cache-control', 'public')
      if (kind === 'expired') local.now += artworkLifetime
      return new Response(kind === 'empty' ? null : bytes, { headers })
    }
    await assert.rejects(client.read(active, recovered.file))
  }
  db.after = undefined
  const late = sessionFor(local)
  db.after = (step, reply) => {
    if (step === 'read') late.end()
    return reply
  }
  await assert.rejects(client.read(late, recovered.file))
  db.after = undefined
  db.denied = true
  await assert.rejects(client.read(active, recovered.file))
  assert.equal(active.signal.aborted, true)
  db.denied = false

  // Stop the first tab at its committed upload and race another tab.
  let entered!: () => void, finish!: () => void
  const busy = new Promise<void>(resolve => { entered = resolve })
  const resume = new Promise<void>(resolve => { finish = resolve })
  db.after = async (step, response) => {
    if (step === 'upload') { entered(); await resume }
    return response
  }
  const photo = selected(jpeg)
  const pending = connect().save(sessionFor(local), photo)
  await busy
  await assert.rejects(connect().save(sessionFor(local), photo), UploadHold)
  finish()
  const saved = await pending
  db.after = undefined
  assert.equal(saved.recovered, false)
  assert.equal(operations.length, 3)
  assert.equal(storage.values.size, 0)
  assert.equal(local.store.creations, 2)
  const original = await client.read(sessionFor(local), saved.file)
  assert.deepEqual(await original.blob.arrayBuffer(), await photo.arrayBuffer())
  db.verify()
  console.log('Checked the fictional transfer client')
}

run().catch(error => { console.error(error); process.exitCode = 1 })
