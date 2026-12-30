import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtemp, unlink, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { localPostgresEnv } from '../../lib/paf/postgres'

async function loopbackPort() {
  const socket = createServer()
  return new Promise<number>((resolve, reject) => {
    socket.once('error', reject)
    socket.listen(0, '127.0.0.1', () => {
      const address = socket.address()
      socket.close(err => {
        if (err || !address || typeof address === 'string') reject(new Error('Local test port unavailable'))
        else resolve(address.port)
      })
    })
  })
}

function run(binary: 'initdb' | 'psql' | 'pg_ctl', args: string[], extra: Record<string, string> = {}) {
  const env = localPostgresEnv(extra)
  return new Promise<void>((resolve, reject) => {
    // PostgreSQL inherits open handles from pg_ctl on Windows. Owned pipes can
    // outlive pg_ctl and prevent Node from observing completion of startup.
    const child = spawn(binary, args, { env, windowsHide: true, stdio: 'ignore', timeout: 120_000 })
    child.once('error', () => reject(new Error(`Cannot launch local ${binary}`)))
    child.once('exit', code => {
      if (code === 0) resolve()
      else reject(new Error(`PAF simulation ${binary} ${args[0]} failed (${code})`))
    })
  })
}

/** Disposable fictional fixture. A new cluster is created on every invocation. */
export async function startCluster() {
  const scratch = await mkdtemp(join(tmpdir(), 'yls-paf-'))
  const data = join(scratch, 'pgdata')
  const log = join(scratch, 'postgres.log')
  const initial = join(scratch, 'bootstrap')
  const admin = randomBytes(32).toString('hex')
  const password = randomBytes(32).toString('hex')
  const port = await loopbackPort()
  await writeFile(initial, admin + '\n', { flag: 'wx', mode: 0o600 })
  try {
    await run('initdb', [
      '--no-locale', '--encoding=UTF8', '--username=paf_initializer', '--auth=scram-sha-256',
      '--pgdata', data, '--pwfile', initial, '--set', 'listen_addresses=127.0.0.1',
      '--set', 'cluster_name=yls_paf_fictional', '--set', 'port=' + port,
      '--set', 'unix_socket_directories=', '--set', 'log_min_error_statement=panic',
    ])
  } finally {
    await unlink(initial)
  }

  let running = false
  async function start() {
    await run('pg_ctl', ['start', '-D', data, '-l', log, '-w', '-t', '30'])
    running = true
  }
  async function stop() {
    if (running) {
      await run('pg_ctl', ['stop', '-D', data, '-m', 'fast', '-w', '-t', '30'])
      running = false
    }
  }
  async function restart() {
    await stop()
    await start()
  }

  await start()
  try {
    await run('psql', [
      '-X', '-w', '-q', '-v', 'ON_ERROR_STOP=1', '-h', '127.0.0.1', '-p', String(port),
      '-U', 'paf_initializer', '-d', 'postgres', '-f', join(__dirname, '20261219172000_paf_local.sql'),
    ], { PGPASSWORD: admin, PAF_LOCAL_SECRET: password, PGCONNECT_TIMEOUT: '5' })
    return { port, password, stop, restart }
  } catch (error) {
    await stop()
    throw error
  }
}
