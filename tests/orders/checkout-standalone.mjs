// Offline PostgreSQL 17 rehearsal. One private backend holds all route writes
// through savepoints and rollback. No listener, psql or database connection.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { createInterface } from 'node:readline'
import { paymentTables } from './disposable-payment-db.mjs'

const migration = file => readFileSync(new URL('../../supabase/migrations/' + file + '.sql', import.meta.url), 'utf8')

export async function checkoutSchema() {
  const [drafts, orders] = migration('20260322000000_order_tables').split('-- orders: submitted orders')
  assert.ok(orders && drafts.includes('users manage own drafts') && !drafts.includes('create table if not exists orders '))
  // Stand-ins for the missing Supabase bootstrap in this disposable cluster.
  // Only the service role exercises the routes. The actual migrations define
  // the checkout review, attempt and refund privileges and triggers.
  return [
    'create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;',
    'create schema auth; create table auth.users (id uuid primary key);',
    "create function auth.uid() returns uuid language sql stable as 'select null::uuid';",
    drafts, migration('20261228180819_checkout_reviews'), await paymentTables(),
    'grant select,update on public.order_drafts to service_role;',
    'grant select on public.user_profiles to service_role;',
    'grant select,insert,update on public.orders to service_role;',
  ].join('\n')
}

// Standalone postgres consumes one line per input command. All statements
// here come from the fixed fixture, not from a caller or a database URL.
function line(sql) {
  const statement = sql.replace(/^[ \t]*--.*$/gm, '').trim().replace(/\s*\r?\n\s*/g, ' ')
  assert.doesNotMatch(statement, /--|\/\*|\b(?:copy|program|dblink|create extension|alter system)\b/i)
  assert.ok(statement.endsWith(';'))
  return statement
}

function session(options, args) {
  const pg = spawn('postgres', args, { ...options, stdio: 'pipe', timeout: 90000 })
  const output = createInterface({ input: pg.stdout })[Symbol.asyncIterator]()
  let failure
  pg.once('error', () => { failure = Error('Could not run standalone PostgreSQL') })
  pg.stdin.on('error', () => { failure ??= Error('Standalone PostgreSQL input closed') })
  createInterface({ input: pg.stderr }).on('line', row => {
    const error = row.match(/(?:ERROR|FATAL|PANIC):\s*(.*)/i)
    if (error) {
      failure ??= Error('Standalone SQL failed: ' + error[1].slice(0, 160))
      pg.kill()
    }
  })
  const closed = new Promise(resolve => pg.once('close', resolve))

  async function query(statement) {
    if (failure) throw failure
    const marker = 'done_' + randomUUID()
    pg.stdin.write(line(statement) + "\nselect '" + marker + "' as done;\n")
    const timer = setTimeout(() => {
      failure ??= Error('Standalone SQL response timed out')
      pg.kill()
    }, 15000)
    try {
      const values = []
      while (true) {
        const { done, value } = await output.next()
        if (failure) throw failure
        assert.ok(!done, 'Standalone backend ended without a statement receipt')
        // The fixture emits a single numeric or hex column per row. Ignore
        // the interactive prompt and column metadata from the debug printer.
        const result = value.match(/\b1:\s+(\w+)\s*=\s*"([^"]*)"/)
        if (!result) continue
        if (result[1] === 'done' && result[2] === marker) return values.join('\n')
        assert.match(result[2], /^[0-9a-f]+$/)
        values.push(result[2])
      }
    } finally {
      clearTimeout(timer)
    }
  }

  let tail = Promise.resolve()
  return {
    sql(statement) {
      tail = tail.then(() => query(statement))
      return tail
    },
    async close() {
      pg.stdin.end()
      const status = await closed
      if (failure) throw failure
      assert.equal(status, 0, 'Unexpected standalone backend exit')
    },
  }
}

export async function openStandaloneCheckout() {
  const ddl = await checkoutSchema()
  const env = {}
  for (const name of ['PATH', 'SystemRoot', 'ComSpec', 'TEMP', 'TMP', 'TMPDIR', 'WINDIR']) {
    if (process.env[name]) env[name] = process.env[name]
  }
  const root = realpathSync(tmpdir())
  const scratch = realpathSync(mkdtempSync(join(root, 'yls-checkout-')))
  const data = join(scratch, 'cluster')
  const options = { env, cwd: scratch, windowsHide: true }
  const args = ['--single', '-D', data, 'postgres']
  function run(file, argv, input = '') {
    const child = spawnSync(file, argv, { ...options, input, encoding: 'utf8', timeout: 90000 })
    if (child.error || child.status !== 0 || /\b(?:ERROR|FATAL|PANIC):/i.test(child.stderr)) {
      throw Error(file + ' failed in private checkout cluster (' + (child.error?.code ?? child.status) + ')')
    }
    return child.stdout
  }
  function cleanup() {
    const resolved = realpathSync(scratch)
    if (dirname(resolved) !== root || resolved !== scratch || !/^yls-checkout-[a-zA-Z0-9]{6}$/.test(basename(scratch))) {
      throw Error('Unexpected checkout scratch directory. No cleanup attempted.')
    }
    rmSync(resolved, { recursive: true, maxRetries: 3 })
  }
  try {
    const version = run('postgres', ['--version']).trim()
    assert.match(version, /^postgres \(PostgreSQL\) 17\.\d+$/)
    assert.equal(run('initdb', ['--version']).trim(), version.replace(/^postgres /, 'initdb '))
    run('initdb', ['-D', data, '--no-locale', '--encoding=UTF8', '--username=postgres', '--auth=reject',
      '--set', 'listen_addresses=', '--set', 'unix_socket_directories=', '--set', 'log_min_error_statement=panic'])
    // Run the DDL separately. The profile migration has its own BEGIN/COMMIT.
    const prepared = run('postgres', args, line(ddl) + "\nselect 'checkout_schema_ready' " +
      "where current_setting('listen_addresses')='' and current_setting('unix_socket_directories')='';\n")
    assert.ok(prepared.includes('checkout_schema_ready'), 'Check the standalone schema and disabled listeners')
    const active = session(options, args)
    return {
      sql: active.sql,
      async close() {
        try {
          await active.close()
          const tables = ['auth.users', 'public.user_profiles', 'public.order_drafts', 'public.checkout_reviews',
            'public.orders', 'public.checkout_attempts', 'public.refund_operations']
          const empty = tables.map(table => 'not exists(select from ' + table + ')').join(' and ')
          const result = run('postgres', args, "select 'checkout_empty' where " + empty + ';\n')
          assert.ok(result.includes('checkout_empty'), 'Synthetic checkout records survived a backend restart')
          console.log('PASS ' + version + ' standalone restart with all seven tables empty')
        } finally {
          cleanup()
        }
      },
    }
  } catch (error) {
    cleanup()
    throw error
  }
}
