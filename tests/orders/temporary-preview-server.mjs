// Private child of temporary-preview-access.mjs. Real built handlers, auth
// and local private Storage. Only the three checkout tables are fictional.
import { readFileSync } from 'node:fs'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { parse } from 'dotenv'
import { localAccounts } from '../reconciliation/staff-session.mjs'
import { previewReads, previewSnapshot } from './preview-records.mjs'

if (!process.send || process.argv[2] !== '--local' || process.env.NODE_ENV !== 'test') {
  throw Error('Use the local preview test')
}
let server, app
process.once('disconnect', async () => {
  server?.close()
  server?.closeAllConnections()
  await app?.close()
  process.exit()
})
const [message] = await once(process, 'message', { signal: AbortSignal.timeout(30000) })
const records = previewSnapshot(message)
const config = localAccounts()
for (const filename of ['.env', '.env.local', '.env.production', '.env.production.local']) {
  try {
    for (const key of Object.keys(parse(readFileSync(filename)))) process.env[key] = ''
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
}
config.configure()
Object.assign(process.env, {
  NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1', NEXT_PUBLIC_APP_URL: 'http://127.0.0.1:3010',
  REDSTONE_API_TEST: 'true', ACCUZIP_CACHE_ONLY: 'true',
})
const origin = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin
globalThis.fetch = previewReads(origin, () => records, globalThis.fetch)
const { default: next } = await import('next')
app = next({ dev: false, hostname: '127.0.0.1', port: 3010 })
await app.prepare()
const handle = app.getRequestHandler()
server = createServer((req, res) => {
  if (req.method !== 'GET' || req.headers.host !== '127.0.0.1:3010' ||
    !/^\/api\/(design\/preview|orders\/proof)\?id=[a-f0-9-]{36}$/.test(req.url)) {
    return res.writeHead(403).end()
  }
  void handle(req, res).catch(() => { if (!res.headersSent) res.writeHead(500); res.end() })
})
await new Promise((resolve, reject) => server.once('error', reject).listen(3010, '127.0.0.1', resolve))
process.send('listening')
