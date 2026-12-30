// Run from the YLS root with node tests/orders/order-review-db.mjs.
// No shell, Docker, listener or connection to a running database.
import { strict as assert } from 'node:assert'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n/g, '\n')
const source = read('order-review.ps1')
const setup = source.match(/^\$setup = @'\n([\s\S]*?)\n'@$/m)?.[1]
const checks = source.match(/^\$checks = @'\n([\s\S]*?)\n'@$/m)?.[1]
assert.ok(setup?.startsWith('begin;\n') && setup.endsWith('create temporary view findings as'))
assert.ok(checks?.startsWith('do $$\n') && checks.endsWith('\nrollback;'))
const report = read('../../scripts/order-review.sql')
const tables = new Map([
  ['campaigns', '20260613000000_consolidate_db1_model'],
  ['orders', '20260613000000_consolidate_db1_model'],
  ['order_dispatches', '20260801010000_order_dispatches'],
  ['vendor_status_callbacks', '20260803000000_vendor_status_callbacks'],
  ['webhook_events', '20260613100000_webhook_events'],
  ['accuzip_validation_jobs', '20260613040000_accuzip_validation_jobs'],
  ['validation_receipts', '20261214180733_protect_validation_receipts'],
  ['checkout_attempts', '20261214173805_protect_payment_operations'],
  ['refund_operations', '20261214173805_protect_payment_operations'],
])

// Include only the table definitions. Never run a migration or a PowerShell script.
const schema = read('order-review-schema.sql').replace(/^-- include table (\w+)$/gm, (_, name) => {
  const file = tables.get(name)
  assert.ok(file, 'Unexpected table in incident schema')
  const ddl = read('../../supabase/migrations/' + file + '.sql').replace(/^[ \t]*--.*$/gm, '')
  const pattern = new RegExp('^create table (?:if not exists )?public\\.' + name + ' \\([^;]+?\\n\\);$', 'm')
  const definition = ddl.match(pattern)?.[0]
  assert.ok(definition && !/\b(?:grant|revoke|alter|drop|execute|copy|truncate)\b/i.test(definition),
    'Review table definition for ' + name)
  tables.delete(name)
  return definition
})
assert.equal(tables.size, 0)

// The standalone backend reads one input line per query. Remove full-line
// comments first so none of the assertions or rollback can be commented out.
function line(sql) {
  const text = sql.replace(/^[ \t]*--.*$/gm, '').trim().replace(/\s*\n\s*/g, ' ')
  assert.doesNotMatch(text, /--|\/\*|\b(?:commit|rollback|begin)\s*;|\b(?:grant|revoke|copy|execute|truncate)\b/i)
  return text
}
const seed = line(setup.slice('begin;'.length))
const assertions = line(checks.slice(0, -'rollback;'.length))
const query = line(report)
assert.match(query, /^with [^;]+;$/i)
assert.doesNotMatch(query, /\b(?:insert|delete|update|alter|drop|call)\b/i)

const env = {}
for (const key of ['PATH', 'SystemRoot', 'ComSpec', 'TEMP', 'TMP', 'TMPDIR', 'WINDIR']) {
  if (process.env[key]) env[key] = process.env[key]
}
const root = realpathSync(tmpdir())
const scratch = realpathSync(mkdtempSync(join(root, 'yls-incidents-')))
const data = join(scratch, 'cluster')

function run(file, args, input) {
  const child = spawnSync(file, args, { cwd: scratch, input, env, windowsHide: true, encoding: 'utf8', timeout: 90000 })
  if (child.error) throw Error(file + ' failed to run ' + child.error.code)
  const errors = child.stderr.split('\n').filter(row => /(?:ERROR|FATAL|PANIC):|error:|failed/i.test(row))
  if (child.status !== 0 || errors.length) {
    throw Error(file + ' failed ' + child.status + ' ' + errors.slice(0, 2).join(' ').slice(0, 240))
  }
  return child.stdout
}

const empty = line(`
  select 'incident_tables_absent' where to_regnamespace('auth') is null
    and not exists (select from pg_class where relnamespace='public'::regnamespace)
    and not exists (select from pg_type where typnamespace='public'::regnamespace);
`)
const single = input => run('postgres', ['--single', '-D', data, 'postgres'], input + '\n')
try {
  run('initdb', ['-D', data, '--no-locale', '--encoding=UTF8', '--username=fictional_incidents',
    '--auth=reject', '--set', 'listen_addresses=', '--set', 'unix_socket_directories=',
    '--set', 'log_min_error_statement=panic'], '')
  for (const withCharge of [false, true]) {
    const output = single([
      'begin;', line(schema),
      ...(withCharge ? ['alter table public.checkout_attempts add column charge_id text;'] : []),
      seed + ' ' + query, assertions, "select 'incident_assertions_passed';", 'rollback;', empty,
    ].join('\n'))
    assert.ok(output.includes('incident_assertions_passed'), 'Incomplete SQL checks')
    const count = output.match(/Incident matrix passed (\d+) scenarios/)?.[1]
    assert.ok(Number(count) >= 40, 'Incomplete incident matrix')
    assert.ok(output.includes('incident_tables_absent'), 'Failed to roll back the incident fixture')
    assert.ok(single(empty).includes('incident_tables_absent'), 'Fixture survived a backend restart')
    console.log('Order review passed ' + (withCharge ? 'with' : 'without') +
      ' charge_id, including ' + count + ' matrix cases, rollback and restart')
  }
} finally {
  const resolved = realpathSync(scratch)
  if (dirname(resolved) !== root || resolved !== scratch || !/^yls-incidents-[a-zA-Z0-9]{6}$/.test(basename(scratch))) {
    throw Error('Unexpected scratch directory. No cleanup attempted.')
  }
  rmSync(resolved, { recursive:true, maxRetries:3 })
}
console.log('Disposable incident cluster removed')
