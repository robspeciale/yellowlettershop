// Opt-in integration fixture. No published ports, Docker network, host files or
// application credentials. All helper containers share PostgreSQL's isolated loopback.
import { execFile } from 'node:child_process'
import { createHmac, randomBytes, randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { PostgrestClient } from '@supabase/postgrest-js'
import { z } from 'zod'

const postgres = 'public.ecr.aws/supabase/postgres:17.6.1.095'
const rest = 'public.ecr.aws/supabase/postgrest:v14.15'
const node = 'node:22-bookworm-slim'
const origin = 'http://127.0.0.1:3000'
const seedShape = z.object({
  id: z.string().uuid(), user_id: z.string().uuid(), status: z.literal('active'),
  updated_at: z.string().datetime({ offset: true }), expires_at: z.string().datetime({ offset: true }),
  order_state: z.record(z.unknown()),
}).strict()

// Never include SQL, request bodies or one-time test passwords in errors.
function docker(args, { input = '', env = {}, timeout = 20000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = execFile('docker', ['--context', 'desktop-linux', ...args], {
      windowsHide: true, timeout, maxBuffer: 8 * 1024 * 1024, env: { ...process.env, ...env },
    }, (error, stdout, stderr) => {
      const step = args[0] === 'exec' ? (args.includes('psql') ? 'psql' : args.includes('node') ? 'relay' : 'startup') : args[0]
      const issue = stderr.match(/no password supplied|password authentication failed|permission denied|not running|does not exist|syntax error/i)
      if (error) reject(new Error('Disposable checkout database: Docker ' + step + ' failed' + (issue ? ' (' + issue[0] + ')' : '')))
      else resolve(stdout.trim())
    })
    child.stdin.on('error', () => reject(new Error('Disposable database input failed')))
    child.stdin.end(input)
  })
}

const ready = `
set -eu
for n in $(seq 1 75); do
  if pg_isready -h 127.0.0.1 -U postgres -d postgres -q; then exit 0; fi
  sleep 1
done
exit 1`

// The actual HTTP client runs inside the isolated network namespace. The
// parent process passes only synthetic queries over the Docker stdin pipe.
const relay = `
const { path, method, headers, body } = JSON.parse(require('node:fs').readFileSync(0, 'utf8'))
fetch('http://127.0.0.1:3000' + path, {
  method, headers, body, redirect: 'error', signal: AbortSignal.timeout(10000),
}).then(async response => {
  process.stdout.write(JSON.stringify({
    status: response.status, headers: Object.fromEntries(response.headers), body: await response.text(),
  }))
}).catch(() => { process.exitCode = 1 })`

async function schema() {
  const sql = name => readFile(new URL('../../supabase/migrations/' + name, import.meta.url), 'utf8')
  const [drafts, orders] = (await sql('20260322000000_order_tables.sql')).split('-- orders: submitted orders')
  if (!orders || !drafts.includes('users manage own drafts') || drafts.includes('create table if not exists orders ')) {
    throw new Error('Check the isolated draft schema boundary')
  }
  return ['set role postgres; set search_path = public, extensions;', drafts,
    await sql('20261228180819_checkout_reviews.sql')].join('\n')
}

// Only this short-lived PostgREST instance recognizes the synthetic identity.
function fixtureToken(secret) {
  const encode = part => Buffer.from(JSON.stringify(part)).toString('base64url')
  const payload = encode({ role: 'service_role', exp: Math.floor(Date.now() / 1000) + 900 })
  const content = encode({ typ: 'JWT', alg: 'HS256' }) + '.' + payload
  return content + '.' + createHmac('sha256', secret).update(content).digest('base64url')
}

export function openReviewDb() { return isolatedDatabase(false) }
export function openUploadDb() { return isolatedDatabase(true) }
export function openDirectoryDb() { return isolatedDatabase(true, false, true) }

export function openPaymentDb() { return isolatedDatabase(false, true) }

async function isolatedDatabase(upload, payment = false, directory = false) {
  const tables = upload ? ['mailing_lists','mailing_list_records','team_members','accuzip_validation_jobs']
    : ['order_drafts', 'checkout_reviews']
  if (directory) tables.push('mailing_list_tags', 'tags', 'mailing_list_versions', 'background_jobs')
  const methods = upload ? ['GET','POST','PATCH','HEAD','DELETE'] : ['GET','POST','PATCH']
  if (process.env.NODE_ENV === 'production' || process.env.DOCKER_HOST ||
      (process.env.DOCKER_CONTEXT && process.env.DOCKER_CONTEXT !== 'desktop-linux') ||
      await docker(['context', 'inspect', 'desktop-linux', '-f', '{{.Endpoints.docker.Host}}']) !==
        'npipe:////./pipe/dockerDesktopLinuxEngine') throw new Error('Use local Docker Desktop only')
  const ddl = upload ? await (await import('./disposable-upload-auth.mjs')).uploadSchema() : await schema()
  const label = (upload ? 'yls.local.upload=' : 'yls.checkout.review=') + randomUUID()
  const password = randomBytes(32).toString('hex')
  const containers = []
  let closed = false
  async function run(args, env = {}) {
    const environment = Object.keys(env).flatMap(name => ['-e', name])
    const id = await docker(['run', '--detach', '--pull', 'never', '--rm', '--label', label,
      ...environment, ...args], { env })
    if (!/^[0-9a-f]{64}$/.test(id)) throw new Error('Missing disposable container ID')
    containers.unshift(id)
    return id
  }

  async function close() {
    if (closed) return
    // Recover partially started fixtures where run failed
    // before returning its ID. Never target unrelated containers.
    const remaining = async () => (await docker(['ps', '-aq', '--no-trunc', '--filter', 'label=' + label]))
      .split(/\s+/).filter(id => /^[0-9a-f]{64}$/.test(id))
    for (let attempt = 0; attempt < 3; attempt++) {
      const ids = await remaining()
      if (!ids.length) { closed = true; return }
      const ordered = [...new Set([...containers.filter(id => ids.includes(id)), ...ids])]
      for (const id of ordered) {
        try { await docker(['rm', '-f', '-v', id]) } catch { /* --rm may have removed it already. Verify below. */ }
      }
      await delay(200)
    }
    if ((await remaining()).length) throw new Error('Verify disposable checkout cleanup for ' + label)
    closed = true
  }

  try {
    const pg = await run(['--network', 'none', '--tmpfs', '/var/lib/postgresql/data:rw,size=512m',
      '--entrypoint', '/bin/sh', postgres, '-c', 'exec docker-entrypoint.sh postgres -D /etc/postgresql'],
    { POSTGRES_PASSWORD: password, POSTGRES_USER: 'supabase_admin', POSTGRES_DB: 'postgres' })
    await docker(['exec', pg, '/bin/sh', '-c', ready], { timeout: 90000 })
    const sql = input => docker(['exec', '-i', '-e', 'PGPASSWORD', pg, 'psql', '-X', '-qAtw', '-v', 'ON_ERROR_STOP=1',
      '-U', 'supabase_admin', '-d', 'postgres', '-f', '-'], { input, env: { PGPASSWORD: password } })
    await sql(ddl)
    if (directory) {
      const { directorySchema } = await import('./disposable-manager-schema.mjs')
      await sql('set role postgres; set search_path = public, extensions;\n' + await directorySchema())
    }
    if (payment) {
      const { paymentSession } = await import('./disposable-payment-db.mjs')
      return { session: await paymentSession(sql, pg, password), close }
    }
    const network = ['--network', 'container:' + pg]
    const secret = randomBytes(32).toString('hex')
    await run([...network, rest], {
      PGRST_DB_URI: 'postgres://authenticator:' + password + '@127.0.0.1:5432/postgres',
      PGRST_DB_ANON_ROLE: 'anon', PGRST_DB_SCHEMAS: 'public', PGRST_SERVER_HOST: '127.0.0.1',
      PGRST_JWT_SECRET: secret,
    })
    const worker = await run([...network, node, 'sleep', upload ? '2400' : '900'])
    const token = fixtureToken(secret)
    const access = upload ? await (await import('./disposable-upload-auth.mjs')).uploadAuth({
      network, secret, password, worker, run, docker, token,
    }) : null
    const connect = credential => new PostgrestClient(origin, {
      async fetch(url, { method, headers, body }) {
        const target = new URL(url)
        if (closed || target.origin !== origin || !tables.includes(target.pathname.slice(1)) ||
            !methods.includes(method) || headers.has('authorization') || headers.has('apikey')) {
          throw new Error('Unexpected disposable review query')
        }
        const outgoing = Object.fromEntries(headers)
        if (credential) outgoing.authorization = 'Bearer ' + credential
        const input = JSON.stringify({ path: target.pathname + target.search, method, headers: outgoing, body })
        const result = JSON.parse(await docker(['exec', '-i', worker, 'node', '-e', relay], { input }))
        return new Response(result.body || null, { status: result.status, headers: result.headers })
      },
    })
    const client = connect(token)
    const from = name => {
      if (closed || !tables.includes(name)) throw new Error('Use the isolated review tables only')
      return client.from(name)
    }
    if (upload) {
      const { data, error } = await from('mailing_lists').select('id')
      if (error || !Array.isArray(data) || data.length) throw Error('Use a new disposable upload database')
      if (directory) {
        const asCustomer = async credential => {
          const user = await access.getUser(credential)
          if (user.error || !user.data.user) throw Error('Fictional sign-in required')
          return { db: connect(credential), owner: user.data.user.id, signal: new AbortController().signal }
        }
        return { from, access, close, asCustomer, anonymous: connect(false) }
      }
      return { from, access, close }
    }
    async function seed(draft) {
      const data = seedShape.parse(draft)
      if (closed) throw new Error('Review fixture closed')
      await sql("insert into auth.users(id) values ('" + data.user_id + "') on conflict (id) do nothing;")
      const { error } = await from('order_drafts').insert(data)
      if (error) throw new Error('Could not seed a fictional draft')
    }
    for (let attempt = 0; attempt < 15; attempt++) {
      const { data, error } = await from('checkout_reviews').select('draft_id')
      if (!error && Array.isArray(data) && !data.length) {
        const anonymous = await connect(false).from('checkout_reviews').select('draft_id')
        if (![401, 403].includes(anonymous.status)) throw new Error('Expected anonymous review access denial')
        return { from, seed, close }
      }
      await delay(350)
    }
    throw new Error('Disposable checkout PostgREST unavailable')
  } catch (error) {
    await close()
    throw error
  }
}
