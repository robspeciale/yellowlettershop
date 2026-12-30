// Local-only integration test. Credentials and tokens live in the fixture process.
import { openReviewDb, openUploadDb } from './disposable-review-db.mjs'
import { createRequire } from 'node:module'
import { strict as assert } from 'node:assert'

if (process.argv.length !== 3 || !['--verify', '--probe', '--review-db', '--local'].includes(process.argv[2]) ||
    process.env.NODE_ENV === 'production') throw Error('Use the isolated order upload test only')

async function probe(db) {
  const identities = new Set()
  for (const name of ['owner', 'neighbor']) {
    const session = await db.access.signIn(name)
    const current = await db.access.getUser(session.access)
    assert.ok(!current.error && current.data.user?.id === session.id)
    identities.add(session.id)
    await db.access.signOut(session.access)
  }
  assert.equal(identities.size, 2)
  console.log('Two isolated fictional sign-ins verified. No supplier or hosted service used.')
}

async function verify(db, api, input) {
  const first = await db.access.signIn('owner')
  const other = await db.access.signIn('neighbor')
  assert.equal((await api.upload('', input)).status, 401, 'anonymous upload')
  assert.equal((await api.list('')).status, 401, 'anonymous listing')
  assert.deepEqual(await api.list(first.access), { status:200, count:0 })
  const attempts = await Promise.all([api.upload(first.access, input), api.upload(first.access, input)])
  assert.ok(attempts.some(res => res.status === 200) && attempts.every(res => [200,409].includes(res.status)))
  assert.equal((await api.upload(first.access, input)).status, 200, 'recover the original upload')
  assert.equal((await api.upload(other.access, input)).status, 409, 'deny reuse across accounts')
  assert.deepEqual(await api.list(first.access), { status:200, count:1 })
  await db.access.signOut(first.access)
  assert.deepEqual(await api.list(other.access), { status:200, count:0 })
  assert.equal(await api.verify(other.access), 404, 'deny other customer')
  assert.equal(await api.verify(''), 401, 'deny signed-out customer')
  await db.access.signOut(other.access)
  const fresh = await db.access.signIn('owner')
  assert.ok(first.access !== fresh.access && first.id === fresh.id)
  assert.deepEqual(await api.list(fresh.access), { status:200, count:1 })
  assert.equal((await api.upload(fresh.access, input)).status, 200, 'same owner and exact replay')
  assert.equal(await api.verify(fresh.access), 200, 'owner verification')
  await db.access.signOut(fresh.access)
  console.log('Concurrent save, replay and three records verified after new login. Other and signed-out accounts blocked.')
}

async function run() {
  const review = process.argv[2] === '--review-db'
  const db = review ? await openReviewDb() : await openUploadDb()
  try {
    if (review) console.log('Disposable approval database and anonymous denial checked.')
    else if (process.argv[2] === '--probe') await probe(db)
    else {
      const require = createRequire(import.meta.url)
      require('../setup/register.js')
      globalThis.fetch = async () => { throw Error('Unexpected network request') }
      const { bindUpload, input, csv, workbook } = require('./upload-session-server.ts')
      const api = await bindUpload(db)
      if (process.argv[2] === '--verify') await verify(db, api, input)
      else {
        const { serve } = await import('./upload-session-browser.mjs')
        await serve(db, api, csv, await workbook())
      }
    }
  } finally {
    await db.close()
    console.log('Disposable database cleanup verified.')
  }
}

run().catch(error => {
  const message = String(error?.message ?? '')
  const safe = /^(?:Disposable checkout database: Docker |Could not create a disposable account|Fictional |Use (?:a new|local Docker)|Local upload sign-in|Check the isolated|Disposable checkout PostgREST unavailable)/
  if (error.code === 'ERR_ASSERTION') console.error('Check the isolated test at',error.stack?.match(/upload-session[^:]*:\d+:\d+/)?.[0])
  console.error(safe.test(message) ? message.slice(0,125) : 'Local order exercise failed. No records printed.')
  process.exitCode = 1
})
