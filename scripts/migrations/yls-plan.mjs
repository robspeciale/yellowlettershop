import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'

export const project = 'lmtpfgfulkynrktdkgpu'
const directory = new URL('../../supabase/migrations/', import.meta.url)
const manifest = new URL('./yls-manifest.json', import.meta.url)
const hash = value => createHash('sha256').update(value).digest('hex')
// The privacy correction can be reviewed and applied independently of checkout.
const phases = ['profile', 3, 4, 5]
const digest = /^[a-f0-9]{64}$/

// No setup or repairs in the inspection path. A missing ledger is an error.
export const historySQL = String.raw`select version, name,
  encode(sha256(convert_to(btrim(replace(array_to_string(statements,E'\n'),E'\r\n',E'\n'),E' \t\n\r'),'utf8')),'hex') as digest
  from supabase_migrations.schema_migrations order by version`

export async function loadFiles() {
  const pins = JSON.parse(await readFile(manifest, 'utf8'))
  const names = (await readdir(directory)).filter(name => /\.sql$/i.test(name)).sort()
  if (names.length !== pins.length || pins.filter(p => p.phase === 0).length !== 38 ||
      pins.filter(p => p.hostedVersion).length !== 4) throw Error('Review migration inventory')
  const versions = new Set()
  const labels = new Set()
  return Promise.all(pins.map(async (pin, i) => {
    const { name, version, hostedVersion, hostedDigest, phase } = pin
    if (!/^[a-z0-9_]+$/.test(name) || labels.has(name) || names[i] !== version + '_' + name + '.sql' ||
        ![0, ...phases, 6].includes(phase) || Boolean(hostedVersion) !== Boolean(hostedDigest) ||
        (hostedVersion && (phase !== 0 || !digest.test(hostedDigest)))) throw Error('Review migration identity')
    labels.add(name)
    for (const id of [version, hostedVersion].filter(Boolean)) {
      if (!/^\d{14}$/.test(id) || versions.has(id)) throw Error('Duplicate or invalid version')
      versions.add(id)
    }
    const sql = (await readFile(new URL(names[i], directory), 'utf8')).replaceAll('\r\n', '\n').trim()
    if (hash(sql) !== pin.digest) throw Error('Review changed migration ' + version)
    return Object.freeze({ ...pin, sql })
  }))
}

function receipt(file) {
  return { version: file.hostedVersion ?? file.version, name: file.name,
    digest: file.hostedDigest ?? (file.phase ? file.digest : null) }
}

export function plan(files, history) {
  if (!Array.isArray(history)) throw Error('Missing migration history')
  const seen = new Set()
  const expected = files.map(receipt)
  for (const row of history) {
    const match = expected.find(item => item.version === row.version)
    if (!match || seen.has(row.version) || match.name !== row.name || match.digest !== row.digest) {
      throw Error('Unexpected migration identity, duplicate or SQL mismatch. Stop for review.')
    }
    seen.add(row.version)
  }
  const missing = files.filter(f => !seen.has(receipt(f).version))
  if (missing.some(f => !f.phase)) throw Error('Incomplete baseline. Never replay historical SQL.')
  const next = phases.find(p => missing.some(f => f.phase === p))
  // Each approved group is atomic. Partial or out-of-order history needs reconciliation.
  const blocked = next === undefined ? [6] : [...phases.slice(phases.indexOf(next)), 6]
  if (files.some(f => blocked.includes(f.phase) && !missing.includes(f))) {
    throw Error('Partial, out-of-order or deferred phase. Stop for review.')
  }
  const selected = missing.filter(f => f.phase === next)
  const before = expected.filter(item => seen.has(item.version))
  const versions = selected.map(f => f.version)
  const planHash = hash(JSON.stringify({ project, before, versions, pins: files.map(f => f.digest) }))
  return { before, versions, planHash, next, pending: missing.map(f => f.version) }
}

function migrationBody(file) {
  let body = file.sql
  // Only this pinned file owns an outer transaction. The phase now owns it.
  if (file.version === '20261213042809') {
    if (!/^--[^\n]*\nbegin;\n[\s\S]*\ncommit;$/.test(body)) throw Error('Review transaction wrapper')
    body = body.replace('\nbegin;\n', '\n').replace(/\ncommit;$/, '')
  }
  if (/(?:^|\n)\s*(?:begin|commit|rollback|end transaction|start transaction)\s*;/i.test(body) ||
      file.sql.includes('$yls_source$') || hash(file.sql) !== file.digest) throw Error('Unsafe migration body')
  return body
}

function transaction(files, current) {
  const before = JSON.stringify(current.before)
  const parts = [`begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';
lock table supabase_migrations.schema_migrations in share row exclusive mode;
do $guard$ begin
  if (select jsonb_agg(to_jsonb(r) order by r.version) from (${historySQL}) r)
    is distinct from $ledger$${before}$ledger$::jsonb then
    raise exception 'History changed after approval';
  end if;
end $guard$;`]
  for (const version of current.versions) {
    const file = files.find(f => f.version === version)
    parts.push(migrationBody(file), `insert into supabase_migrations.schema_migrations(version,name,statements)
values ('${version}','${file.name}',array[$yls_source$${file.sql}$yls_source$]);`)
  }
  parts.push('commit;')
  return parts.join('\n')
}

// The hosted entry point only imports inspect(). Rehearsal supplies a disposable transport.
export async function inspect(query) {
  const files = await loadFiles()
  return plan(files, await query(historySQL))
}

export async function executePhase(query, approval) {
  const files = await loadFiles()
  const current = plan(files, await query(historySQL))
  if (!current.next || approval?.project !== project || current.planHash !== approval.planHash ||
      JSON.stringify(approval.versions) !== JSON.stringify(current.versions)) {
    throw Error('Require the exact project, pending phase list and current plan hash')
  }
  const statement = transaction(files, current)
  let interrupted = false
  try {
    await query(statement)
  } catch {
    interrupted = true
  }
  let after
  try {
    after = plan(files, await query(historySQL))
  } catch {
    throw Error('Outcome uncertain. Verify schema and history before any retry.')
  }
  const remaining = current.pending.filter(v => !current.versions.includes(v))
  if (JSON.stringify(after.pending) !== JSON.stringify(remaining)) {
    throw Error('Exact commit unconfirmed. Stop and reconcile before retrying.')
  }
  if (interrupted) throw Error('Confirmation interrupted. Receipts present. Verify schema and do not replay.')
  return after
}
