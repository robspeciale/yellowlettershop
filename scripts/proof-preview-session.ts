import { spawn } from 'node:child_process'
import { X509Certificate } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { safetyScan, type Scan } from '../lib/orders/preview-retention'

export function connectionSettings(site: string, database: string, password?: string) {
  const ref = /^https:\/\/([a-z]{20})\.supabase\.co$/.exec(site)?.[1]
  const uri = new URL(database)
  const user = decodeURIComponent(uri.username)
  const direct = uri.hostname === `db.${ref}.supabase.co` && user === 'postgres'
  const pool = /^aws-\d+-[a-z0-9-]+\.pooler\.supabase\.com$/.test(uri.hostname) && user === 'postgres.' + ref
  if (!ref || !/^postgres(ql)?:$/.test(uri.protocol) || !(direct || pool) ||
      !['','5432'].includes(uri.port) || uri.pathname !== '/postgres') throw Error('Check YLS project')
  // YLS's backup URL uses a placeholder. The separate password is authoritative.
  const secret = password || decodeURIComponent(uri.password)
  if (!secret || /^\[YOUR.PASSWORD\]$/i.test(secret)) throw Error('Missing database login')
  return {
    PGHOST: uri.hostname, PGPORT: '5432', PGDATABASE: 'postgres', PGUSER: user,
    PGPASSWORD: secret, PGSSLMODE: 'verify-full', PGSSLROOTCERT: 'system',
    PGCONNECT_TIMEOUT: '10', PGCLIENTENCODING: 'UTF8', PGAPPNAME: 'yls-preview-retention',
  }
}

// Only the two current production roots from the installed Supabase CLI.
// Do not change Windows trust settings or accept the staging certificate.
export function productionRoots(cli: string) {
  const pins = new Set([
    '807025ad50d4ed219d2c9c7d299c004f824eb00cf7f65afef607d07b72e6cafa',
    '5f9b77951a7aa1303f9b58eea9bfa89e358cfdc15f9786ff10d4930a722c9ae2',
  ])
  const source = readFileSync(cli).toString('latin1')
  const roots: string[] = []
  for (const match of source.matchAll(/-----BEGIN CERTIFICATE-----[\r\nA-Za-z0-9/=+]+-----END CERTIFICATE-----/g)) {
    const cert = new X509Certificate(match[0])
    if (cert.ca && pins.delete(cert.fingerprint256.toLowerCase().replace(/:/g, ''))) roots.push(cert.toString())
  }
  if (!roots.length) throw Error('Verified YLS certificate unavailable')
  return roots.join('\n')
}

export function snapshotQuery(report: string, final: boolean) {
  const references = new Set(Array.from(report.matchAll(/\bfrom (public\.[a-z_]+)\b/g), m => m[1]))
  if (references.size !== 19 || /;|^\s*\\/m.test(report)) throw Error('Review the reference inventory')
  const locks = Array.from(references).sort().join(', ')
  return `
    begin ${final ? '' : 'read only'};
    set local statement_timeout='5s';
    set local idle_in_transaction_session_timeout='10s';
    set local time zone 'UTC';
    set local row_security=off;
    ${final ? `lock table ${locks} in share mode nowait;` : ''}
    select jsonb_build_object(
      'time',floor(extract(epoch from clock_timestamp()) * 1000)::bigint,
      'private',(select public is false from storage.buckets where id='design-previews'),
      'candidates',coalesce((select jsonb_agg(q) from (${report}) q),'[]'::jsonb)
    ) where current_user='postgres' and current_database()='postgres'
      and pg_try_advisory_xact_lock(684103802056909);
    \\echo END_SCAN
  `
}

// All connection settings are passed privately. Do not relay psql diagnostics,
// object paths or login material to task history or process arguments.
export async function withInventory(
  psql: string, settings: ReturnType<typeof connectionSettings>, sql: string, final: boolean,
  action: (scan: Scan, signal: AbortSignal) => Promise<void>,
) {
  const command = snapshotQuery(sql, final)
  const proc = spawn(psql, ['-X', '-qAtw', '-v', 'ON_ERROR_STOP=1', '-P', 'pager=off'], {
    windowsHide: true, stdio: ['pipe','pipe','ignore'],
    env: { SystemRoot: process.env.SystemRoot, NODE_ENV: process.env.NODE_ENV, ...settings },
  })
  const controller = new AbortController()
  const stop = () => controller.abort()
  const done = new Promise<boolean>(resolve => {
    proc.once('error', () => { stop(); resolve(false) })
    proc.once('exit', code => { stop(); resolve(code === 0) })
  })
  proc.stdin.on('error', stop)
  const timer = setTimeout(() => { stop(); proc.kill() }, 25_000)
  const lines = createInterface({ input: proc.stdout })
  const reader = lines[Symbol.asyncIterator]()
  try {
    proc.stdin.write(command.trim() + '\n')
    const row = await reader.next()
    if (row.done || !row.value.startsWith('{') || (await reader.next()).value !== 'END_SCAN') {
      throw Error('Incomplete or concurrent scan')
    }
    const scan = safetyScan.parse(JSON.parse(row.value))
    controller.signal.throwIfAborted()
    await action(scan, controller.signal)
    controller.signal.throwIfAborted()
    proc.stdin.end('rollback;\n\\q\n')
    if (!await done) throw Error('Unable to confirm transaction close')
  } finally {
    clearTimeout(timer)
    lines.close()
    if (proc.exitCode === null) proc.kill()
  }
}
