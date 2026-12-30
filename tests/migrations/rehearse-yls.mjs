// Opt-in, local-only rehearsal. No credentials, application data or URLs from the environment.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { executePhase, historySQL, inspect, loadFiles, project } from '../../scripts/migrations/yls-plan.mjs'

const image = 'public.ecr.aws/supabase/postgres:17.6.1.095'
const label = 'yls.migration.rehearsal=' + randomUUID()
const password = randomBytes(32).toString('hex')
const fixture = name => readFileSync(new URL(name, import.meta.url), 'utf8')
const sha = text => createHash('sha256').update(text).digest('hex')

function invoke(program, args, input = '', env = {}) {
  const result = spawnSync(program, args, { input, env: { ...process.env, ...env }, windowsHide: true,
    encoding: 'utf8', timeout: 100000, maxBuffer: 16 * 1024 * 1024 })
  if (result.status !== 0) {
    // Only the first diagnostic from the synthetic database. No SQL or child command lines.
    const diagnostic = result.stderr?.match(/(?:psql:<stdin>:\d+: )?(?:ERROR|FATAL):[^\n]*/)?.[0]
    throw Error(diagnostic || 'Local ' + program + ' failed during ' + (args[2] ?? 'setup'))
  }
  return result.stdout.trim()
}
const docker = (args, input, env) => invoke('docker', ['--context', 'desktop-linux', ...args], input, env)

function platform() {
  if (process.env.NODE_ENV === 'production' || process.env.DOCKER_HOST ||
      (process.env.DOCKER_CONTEXT && process.env.DOCKER_CONTEXT !== 'desktop-linux') ||
      docker(['context', 'inspect', 'desktop-linux', '-f', '{{.Endpoints.docker.Host}}']) !==
        'npipe:////./pipe/dockerDesktopLinuxEngine') throw Error('Use local Docker Desktop only')
  const base = invoke('pwsh.exe', ['-NoProfile', '-File', 'tests/orders/phase0-install.ps1', '-BatchSetup'])
  const boundary = base.indexOf('\\echo Checking 20260101000000_baseline_user_profiles.sql')
  if (boundary < 0 || !base.startsWith('set role supabase_storage_admin;')) throw Error('Review platform fixture')
  return base.slice(0, boundary)
}

const startup = `set -eu
for n in $(seq 1 75); do
 if pg_isready -h 127.0.0.1 -U postgres -d postgres -q; then exit 0; fi
 sleep 1
done
exit 1`

function cleanup() {
  const remaining = () => docker(['ps','-aq','--no-trunc','--filter','label=' + label]).split(/\s+/).filter(Boolean)
  for (const id of remaining()) {
    assert.match(id, /^[0-9a-f]{64}$/)
    docker(['rm','-f','-v', id])
  }
  assert.deepEqual(remaining(), [])
  console.log('PASS disposable database removed')
}

// Store only statement receipts inside the disposable ledger. Never replay remote SQL.
function baseline(files) {
  const history = files.filter(f => !f.phase)
  const receipts = history.map(f => {
    let source = 'null'
    if (f.hostedVersion) {
      // The hosted callback statement omits the inline explanatory comments.
      const body = f.name === 'vendor_status_callbacks'
        ? f.sql.replace(/^  --.*\n|^-- (RLS|background_jobs).*?\n/gm, '') : f.sql
      assert.equal(sha(body), f.hostedDigest)
      source = 'array[$fixture$' + body + '$fixture$]'
    }
    return `insert into supabase_migrations.schema_migrations(version,name,statements)
      values ('${f.hostedVersion ?? f.version}','${f.name}',${source});`
  })
  return [
    `create type public.campaign_status as enum ('draft','pending_payment','proofs_pending','proofs_approved',
     'validating','payment_captured','in_production','shipped','completed','cancelled');`,
    ...history.map(f => f.sql), "set yls.fixture = 'empty';", fixture('hosted-baseline.sql'), ...receipts,
  ].join('\n')
}

const seed = `insert into auth.users(id) values ('00000000-0000-4000-8000-000000000001'),
  ('00000000-0000-4000-8000-000000000002');
insert into public.orders(created_by,status,payment_status,total_cost,stripe_payment_intent_id)
  values ('00000000-0000-4000-8000-000000000001','submitted','authorized',10,'pi_fixture_one');
insert into public.mailing_lists(id,name,created_by) values
  ('00000000-0000-4000-8000-000000000003','Rehearsal','00000000-0000-4000-8000-000000000001');
insert into public.mailing_list_records(mailing_list_id,status)
  values ('00000000-0000-4000-8000-000000000003','doNotContact');
update public.mailing_lists set record_count = 9 where name = 'Rehearsal';`

const profileCheck = `begin;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated","user_metadata":{"role":"admin"}}';
select count(*) from public.user_profiles where user_id <> auth.uid();
rollback;`

function checkProfileIsolation(sql, stage) {
  assert.equal(sql(profileCheck), '0', 'HOLD cross-account profile visible ' + stage)
  console.log('PASS no unrelated profiles visible', stage)
}

function verifyMetadata(sql) {
  const meta = JSON.parse(sql(fixture('schema-metadata.sql')))
  const expected = {
    enums: [[5,"75e6958689c971b8056e06108063321a02de2be02f72a3dedb5f36fefba93baa"]],
    grants: [[49,"88c965eb17bcf578314e02878f4f72ba4734c4a3f600b90c8cfd56b88694cffb"]],
    tables: [[49,"71a6c8a2b8925b8c05273b7a5fe0a194f047188786aaa27a0abe2ff618d92452"]],
    columns: [[237,"b967befa1b477fba814509f9958f823d4211f9c2518d46d71728cff957290bb8"],[249,"7c2e717a8b1e315b38f5b199cf32caf7089a9914651adfc69e4627eb338d3cc1"],[111,"8953da417f041e4e9e68b5dc1c6c375cb71245ed1f5ff50b93e4b63f5829f237"]],
    indexes: [[160,"b7bc5b4ee8c71c74e02ece40a62f84784acfde88b55c7524ca77f2ee70fe1964"]],
    policies: [[59,"34b3338c123e60d8470faca7b61e8ae79d3ba4a5ca48fa629e92a0482bd6d9c4"]],
    triggers: [[11,"542e1ffd41ed7952ed842fed1d248b84a5716b5ff43dace2a9dd95e70a906f4a"]],
    functions: [[29,"a03b517a6173d82fd848ebb9759770845fba1257b97ca235a953ba27ce47fd51"]],
    constraints: [[172,"f5d8798cc93a13616b99e7a62a9ffcef9b4928f94a81c43c8754317f3940de57"]],
  }
  assert.deepEqual(Object.keys(meta).sort(), Object.keys(expected).sort())
  const changed = new Set()
  for (const [key, slices] of Object.entries(expected)) {
    const pairs = Object.entries(meta[key]).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
    for (const [n, digest] of slices) {
      if (sha(JSON.stringify(pairs.splice(0,n))) !== digest) {
        changed.add(key)
      }
    }
    if (pairs.length) changed.add(key)
  }
  if (changed.size) throw Error('Review baseline ' + [...changed].join(', '))
  console.log('PASS 9 public schema metadata groups')
}

function assertions(sql, names) {
  for (const name of names) {
    const body = fixture('../../supabase/tests/' + name + '.sql').replace(/^[ \t]+rollback;[ \t]*\r?$/gim, '')
    assert.doesNotMatch(body, /^\s*(begin|commit|rollback)\s*;/im)
    sql(['begin;',body,'rollback;'].join('\n'))
    console.log('PASS',name)
  }
}

async function rehearse(db) {
  const sql = stmt => db("set role postgres;\n" + stmt)
  const transport = async stmt => stmt === historySQL
    ? JSON.parse(sql('select json_agg(r) from (' + historySQL + ') r;'))
    : sql(stmt)
  const before = await inspect(transport)
  assert.equal(before.before.length, 38)
  assert.equal(before.next, 'profile')
  verifyMetadata(sql)
  assert.equal(sql(profileCheck), '1', 'Expected the known privacy defect on the historical fixture')
  console.log('Reproduced pre-upgrade visibility of one unrelated fictional profile')
  const fail = async (approval, inject, pattern) => {
    let failure
    let sent = 0
    const broken = async stmt => {
      if (stmt === historySQL) return transport(stmt)
      sent++
      inject?.()
      try { return await transport(stmt) } catch (error) { failure = error.message; throw error }
    }
    await assert.rejects(executePhase(broken, approval), /unconfirmed|uncertain/)
    assert.match(failure, pattern)
    assert.equal(sent, 1)
  }

  const failReceipt = async approval => {
    const last = approval.versions.at(-1)
    assert.match(last, /^\d{14}$/)
    sql(`create function supabase_migrations.fail_insert() returns trigger language plpgsql as $$
      begin if new.version='${last}' then raise exception 'injected receipt failure'; end if; return new; end $$;
      create trigger fail_receipt before insert on supabase_migrations.schema_migrations
      for each row execute function supabase_migrations.fail_insert();`)
    await fail(approval, null, /injected receipt failure/)
    sql('drop trigger fail_receipt on supabase_migrations.schema_migrations; drop function supabase_migrations.fail_insert();')
  }
  const privacy = { ...before, project }
  sql('create policy unreviewed_fixture on public.user_profiles for select using (false);')
  await fail(privacy, null, /Review unexpected profile policies/)
  assert.deepEqual(await inspect(transport), before)
  sql('drop policy unreviewed_fixture on public.user_profiles;')
  console.log('PASS unexpected policy stopped the privacy change before receipt')
  await failReceipt(privacy)
  assert.deepEqual(await inspect(transport), before)
  verifyMetadata(sql)
  assert.equal(sql("select to_regnamespace('yls_profile_access') is null;"), 't')
  assert.equal(sql(profileCheck), '1')
  console.log('PASS interrupted privacy correction rolled back completely')
  const payments = await executePhase(transport, privacy)
  assert.equal(payments.next, 3)
  assert.equal(payments.before.length, 39)
  await assert.rejects(executePhase(transport, privacy), /Require/)
  checkProfileIsolation(sql, 'after standalone correction')
  assertions(sql, ['profile_access'])
  const protectedSchema = sql(fixture('schema-metadata.sql'))
  const checkBaseline = async () => {
    assert.deepEqual(await inspect(transport), payments)
    assert.equal(sql(fixture('schema-metadata.sql')), protectedSchema)
    assert.equal(sql("select record_count from public.mailing_lists where name='Rehearsal';"),'9')
    checkProfileIsolation(sql, 'after rejected payment upgrade')
  }
  const approval = { ...payments, project }
  sql(`insert into public.orders(created_by,status,payment_status,total_cost,stripe_payment_intent_id)
    values ('00000000-0000-4000-8000-000000000002','submitted','authorized',11,'pi_fixture_one');`)
  await fail(approval, null, /could not create unique index/)
  sql("delete from public.orders where total_cost = 11;")
  await checkBaseline()
  console.log('PASS duplicate payment reference stops upgrade')

  await failReceipt(approval)
  await checkBaseline()
  console.log('PASS final receipt failure rolls back all four migrations and recount')

  await fail(approval, () => sql("insert into supabase_migrations.schema_migrations(version) values ('unexpected');"), /History changed/)
  sql("delete from supabase_migrations.schema_migrations where version = 'unexpected';")
  await checkBaseline()
  console.log('PASS changed ledger after planning stops execution')

  let sends = 0
  await assert.rejects(executePhase(async stmt => {
    if (stmt === historySQL) return transport(stmt)
    sends++
    await transport(stmt)
    throw Error('Simulated lost response after commit')
  }, approval), /Receipts present/)
  await assert.rejects(executePhase(transport, approval), /Require/)
  assert.equal(sends,1)
  let current = await inspect(transport)
  assert.equal(current.before.length,43)
  console.log('PASS lost confirmation, verified receipts and blocked replay')
  sql(fixture('checks.sql'))
  assertions(sql, ['checkout_isolation','payment_operations','validation_receipts','checkout_charge'])
  checkProfileIsolation(sql, 'after payment protections')
  assert.equal(current.next,4)
  current = await executePhase(transport, { ...current, project })
  assertions(sql, ['mailing_exclusions','mailing_list_grant_boundaries'])
  assert.equal(current.next,5)
  current = await executePhase(transport, { ...current, project })
  assertions(sql, ['checkout_reviews','profile_access'])
  assert.equal(current.before.length, 46)
  assert.deepEqual(current.pending,['20261227203914', '20261229155853', '20261229185816'])
  await assert.rejects(executePhase(transport, { ...current, project }), /Require/)
  sql(fixture('checks.sql'))
  checkProfileIsolation(sql, 'after all eight changes')
  console.log('PASS owner isolation for orders, profile write guard, preserved data, batching, upload and pending checkout changes deferred')
  return { before, current }
}

const files = await loadFiles()
const setup = platform()
try {
  const pg = docker(['run','--detach','--pull','never','--rm','--label', label,
    '--network','none','--tmpfs','/var/lib/postgresql/data:rw,size=512m',
    '-e','POSTGRES_PASSWORD','-e','POSTGRES_USER=supabase_admin','-e','POSTGRES_DB=postgres',
    '--entrypoint','/bin/sh',image,'-c','exec docker-entrypoint.sh postgres -D /etc/postgresql -c max_worker_processes=0'],
  '', { POSTGRES_PASSWORD: password })
  assert.match(pg,/^[a-f0-9]{64}$/)
  docker(['exec',pg,'/bin/sh','-c',startup])
  const connect = database => input => docker(['exec','-i','-e','PGPASSWORD',pg,'psql','-X','-qAtw',
    '-v','ON_ERROR_STOP=1','-U','supabase_admin','-d',database,'-f','-'],
  "set client_min_messages = warning;\n" + input, { PGPASSWORD:password })
  const control = connect('template1')
  // This disposable instance starts without background workers so the initial
  // empty database can be cloned with its extension dependencies intact.
  control('create database yls_rehearsal owner postgres template postgres;')
  const db = connect('yls_rehearsal')
  db([setup,baseline(files),seed].join('\n'))
  control('create database yls_snapshot owner postgres template yls_rehearsal;')
  const { before, current } = await rehearse(db)
  control('create database yls_recovered owner postgres template yls_snapshot;')
  const restored = input => connect('yls_recovered')('set role postgres;\n' + input)
  verifyMetadata(restored)
  assert.equal(restored("select record_count from public.mailing_lists where name='Rehearsal';"), '9')
  const transport = async stmt => stmt === historySQL
    ? JSON.parse(restored('select json_agg(r) from (' + historySQL + ') r;')) : restored(stmt)
  let again = await inspect(transport)
  assert.deepEqual(again, before)
  assert.equal(restored(profileCheck), '1', 'Pre-correction backup must be isolated until repaired')
  for (const phase of ['profile',3,4,5]) {
    assert.equal(again.next,phase)
    again = await executePhase(transport,{...again,project})
    checkProfileIsolation(restored, 'after restored phase ' + phase)
  }
  assert.deepEqual(again, current)
  restored(fixture('checks.sql'))
  assertions(restored, ['profile_access'])
  assert.equal(db(fixture('schema-metadata.sql')),restored(fixture('schema-metadata.sql')))
  console.log('PASS isolated snapshot restore and repeat upgrade match')
} finally {
  cleanup()
}
