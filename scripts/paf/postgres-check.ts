// Run explicitly with node -r ./tests/setup/register.js scripts/paf/postgres-check.ts
import { strict as assert } from 'node:assert'
import { execFile } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { localPostgresEnv, PafPostgres } from '../../lib/paf/postgres'
import { startCluster } from './cluster'

type Cluster = Awaited<ReturnType<typeof startCluster>>

function SQL(cluster: Cluster, statement: string) {
  const env = localPostgresEnv({ PGPASSWORD: cluster.password, PGCONNECT_TIMEOUT: '4' })
  return new Promise<string>((resolve, reject) => {
    execFile('psql', [
      '-X', '-w', '-qAt', '-v', 'ON_ERROR_STOP=1', '-h', '127.0.0.1', '-p', String(cluster.port),
      '-d', 'postgres', '-U', 'paf_service', '-c', statement,
    ], { env, windowsHide: true, timeout: 10_000 }, (error, out) => {
      if (error) reject(new Error('PAF storage verification failed'))
      else resolve(out.trim())
    })
  })
}

async function verify() {
  const cluster = await startCluster()
  try {
    const connection = {
      port: cluster.port, password: cluster.password, secret: randomBytes(32), namespace: 'service',
    }
    const store = new PafPostgres(connection)
    const copy = new PafPostgres(connection)
    const isolated = new PafPostgres({ ...connection, namespace: 'yls' })
    assert.throws(() => new PafPostgres({ ...connection, namespace: 'owner details' }))
    assert.throws(() => new PafPostgres({ ...connection, secret: Buffer.alloc(12) }))
    await assert.rejects(store.write(-1, 'invalid revision'))
    assert.deepEqual(await store.read(), { version: 0, value: null })
    assert.equal(await store.write(1, 'missing snapshot'), false)
    assert.equal(await SQL(cluster, `select current_setting('cluster_name'), inet_server_addr()::text,
        current_user, has_table_privilege('paf_local.snapshots', 'DELETE'),
        has_table_privilege('paf_local.snapshots', 'TRUNCATE'),
        has_column_privilege('paf_local.snapshots','name','UPDATE')`),
      'yls_paf_fictional|127.0.0.1/32|paf_service|f|f|f')
    console.log('PASS isolated database, restricted role, invalid inputs, empty and missing snapshots')

    const fixtures = ['Fictional α', 'Fictional β']
    const first = await Promise.all([store.write(0, fixtures[0]), copy.write(0, fixtures[1])])
    assert.equal(first.filter(Boolean).length, 1)
    assert.deepEqual(await store.read(), { version: 1, value: fixtures[first.indexOf(true)] })
    assert.deepEqual(await isolated.read(), { version: 0, value: null })
    const claims = await Promise.all([store.write(1, fixtures[0]), copy.write(1, fixtures[1])])
    assert.equal(claims.filter(Boolean).length, 1)
    const winner = await store.read()
    assert.deepEqual(winner, { version: 2, value: fixtures[claims.indexOf(true)] })
    assert.equal(await store.write(0, 'stale'), false)
    assert.equal(await store.write(1, 'stale'), false)
    assert.deepEqual(await copy.read(), winner)
    console.log('PASS concurrent insert and update, stale writes, Unicode and namespace separation')

    const row = "select sealed from paf_local.snapshots where name = 'service'"
    const ciphertext = await SQL(cluster, row)
    assert.ok(ciphertext && !Buffer.from(ciphertext, 'base64').includes('Fictional'))
    await assert.rejects(new PafPostgres({ ...connection, secret: randomBytes(32) }).read())
    await SQL(cluster, `insert into paf_local.snapshots select 'yls', revision, sealed
                       from paf_local.snapshots where name='service'`)
    await assert.rejects(isolated.read())
    await SQL(cluster, "update paf_local.snapshots set revision=revision+1 where name='yls'")
    await assert.rejects(isolated.read())
    console.log('PASS encrypted storage, wrong key and copied ciphertext refused')

    await cluster.restart()
    assert.deepEqual(await new PafPostgres(connection).read(), winner)
    assert.equal(await store.write(winner.version, ''), true)
    assert.deepEqual(await store.read(), { version: 3, value: '' })
    await SQL(cluster, "update paf_local.snapshots set revision=revision+1 where name='service'")
    await assert.rejects(store.read())
    console.log('PASS actual PostgreSQL restart, empty string round trip and revision binding')

    await cluster.stop()
    await assert.rejects(store.read(), /unavailable/)
    await assert.rejects(store.write(4, 'offline'), /unavailable/)
    console.log('PASS outage never looks like an empty database or a conflict')
  } finally {
    await cluster.stop()
  }
}

verify().catch(error => {
  console.error(error instanceof Error ? error.message : 'PAF database checks failed')
  process.exitCode = 1
})
