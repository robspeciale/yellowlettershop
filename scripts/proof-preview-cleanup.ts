import { createHash, createHmac, randomUUID } from 'node:crypto'
import { closeSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseEnv } from 'node:util'
import { StorageClient } from '@supabase/storage-js'
import { cleanPreviews, previewPath, reviewState, type ReviewState, type Scan } from '../lib/orders/preview-retention'
import { connectionSettings, productionRoots, withInventory } from './proof-preview-session'

const bucket = 'design-previews'

function readConfig(path: string, keys: RegExp) {
  return parseEnv(readFileSync(path, 'utf8').split(/\r?\n/).filter(line => keys.test(line)).join('\n'))
}

export function reviewJournal(directory: string, key: Buffer) {
  const file = join(directory, 'review.json')
  const present = (name: string) => !!lstatSync(name, { throwIfNoEntry: false })
  const sign = (s: string) => createHmac('sha256', key).update(s).digest('hex')
  return {
    held: (id: string) => present(join(directory, 'PAUSE')) || present(join(directory, id + '.hold')),
    read(): ReviewState | undefined {
      if (!present(file)) return
      if (!lstatSync(file).isFile()) throw Error('Unexpected review record')
      const { state, signature } = JSON.parse(readFileSync(file, 'utf8'))
      if (sign(JSON.stringify(state)) !== signature) throw Error('Review file changed')
      return reviewState.parse(state)
    },
    save(state: ReviewState) {
      const temporary = join(directory, randomUUID() + '.tmp')
      const fd = openSync(temporary, 'wx', 0o600)
      try {
        writeFileSync(fd, JSON.stringify({ state, signature: sign(JSON.stringify(state)) }, null, 2))
        fsyncSync(fd)
      } finally { closeSync(fd) }
      renameSync(temporary, file)
    },
  }
}

// Serialize even the review-only part of two simultaneous scheduled runs.
// A hard crash leaves this lock in place for operator reconciliation.
export async function exclusive(directory: string, action: () => Promise<void>) {
  const lock = join(directory, 'running.lock')
  closeSync(openSync(lock, 'wx', 0o600))
  try { await action() } finally { unlinkSync(lock) }
}

export async function removePreview(
  site: string, secret: string, name: string, signal: AbortSignal, transport = fetch,
) {
  if (!previewPath.test(name)) throw Error('Unexpected preview path')
  const api = site + '/storage/v1'
  const storage = new StorageClient(api, { apikey: secret, Authorization: 'Bearer ' + secret }, (url, options) => {
    if (url !== api + '/object/' + bucket || options?.method !== 'DELETE' ||
        options?.body !== JSON.stringify({ prefixes: [name] })) throw Error('Unexpected storage request')
    signal.throwIfAborted()
    return transport(url, { ...options, redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(3000)]) })
  })
  const result = await storage.from(bucket).remove([name])
  if (result.error || result.data.length !== 1 || result.data[0].name !== name ||
      result.data[0].bucket_id !== bucket) throw Error('Verify original removal')
}

async function main() {
  const [mode, pin] = process.argv.slice(2)
  if (!['--check','--run'].includes(mode) || !/^[a-f0-9]{64}$/.test(pin) ||
      process.env.NODE_DEBUG || process.env.SSLKEYLOGFILE || process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0') {
    throw Error('Invalid configuration')
  }
  const root = join(__dirname, '..')
  const storage = readConfig(join(root, '.env.hosted.bak'), /^(NEXT_PUBLIC_SUPABASE_URL|SUPABASE_URL|SUPABASE_SERVICE_ROLE_KEY)=/)
  const { DATABASE_URL, DATABASE_PASSWORD } = readConfig(join(root, '.env.backup.local'), /^(DATABASE_URL|DATABASE_PASSWORD)=/)
  const site = storage.SUPABASE_URL
  const secret = storage.SUPABASE_SERVICE_ROLE_KEY
  if (!site || site !== storage.NEXT_PUBLIC_SUPABASE_URL || !secret || !DATABASE_URL ||
      createHash('sha256').update(site).digest('hex') !== pin) throw Error('Wrong project')
  const settings = connectionSettings(site, DATABASE_URL, DATABASE_PASSWORD)
  const directory = join(root, '.temp', 'proof-review')
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  if (!lstatSync(directory).isDirectory()) throw Error('Unexpected review location')
  const cert = join(directory, randomUUID() + '.crt')
  writeFileSync(cert, productionRoots(join(root, 'node_modules/supabase/bin/supabase.exe')), { flag: 'wx', mode: 0o600 })
  settings.PGSSLROOTCERT = cert
  try {
    await runCleanup(mode, pin, directory, settings, site, secret)
  } finally { unlinkSync(cert) }
}

async function runCleanup(
  mode: string, pin: string, directory: string, settings: ReturnType<typeof connectionSettings>,
  site: string, secret: string,
) {
  const sql = readFileSync(join(__dirname, 'proof-preview-review.sql'), 'utf8')
  const psql = 'C:\\Program Files\\PostgreSQL\\17\\bin\\psql.exe'
  const inventory = (final: boolean, act: (scan: Scan, signal: AbortSignal) => Promise<void>) =>
    withInventory(psql, settings, sql, final, act)
  const scanOnly = async () => {
    let result: Scan | undefined
    await inventory(false, async scan => { result = scan })
    if (!result) throw Error('Scan missing')
    return result
  }
  if (mode === '--check') {
    console.log({ private: true, eligible: (await scanOnly()).candidates.length })
    return
  }
  await exclusive(directory, async () => {
    const key = createHmac('sha256', secret).update('yls-review-v1:' + pin + ':' + sql).digest()
    const journal = reviewJournal(directory, key)
    let connection: AbortSignal | undefined
    const state = await cleanPreviews(await scanOnly(), journal.read(), {
      ...journal,
      withGuard: action => inventory(true, async (scan, signal) => {
        connection = signal
        try { await action(scan) } finally { connection = undefined }
      }),
      async removeOne(name) {
        if (!connection) throw Error('Final check unavailable')
        await removePreview(site, secret, name, connection)
      },
    })
    console.log({ underReview: state.review.length, removedToDate: state.removed })
  })
}

if (require.main === module) main().catch(() => {
  console.error('Preview cleanup stopped. Check the private review record and original file before resuming.')
  process.exitCode = 1
})
