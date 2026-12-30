// No project credentials. Reuse list and membership definitions in a new
// PostgreSQL 17 cluster with fictional IDs and the established single counter.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import { withDisposablePostgres } from './disposable-postgres.mjs'

const read = file => readFileSync(new URL('../../supabase/' + file, import.meta.url), 'utf8').replaceAll('\r\n', '\n')
const base = read('migrations/20260613000000_consolidate_db1_model.sql')
const counters = read('migrations/20261213042809_protect_customer_checkout.sql')
const migration = read('migrations/20261229155853_track_pending_order_uploads.sql')
const checks = read('tests/pending_order_uploads.sql')
assert.ok(counters.includes('drop trigger if exists update_mailing_list_record_count_trigger on public.mailing_list_records'))
const teams = read('migrations/20260616000000_team_members_invitations.sql')
const section = (left, right, source = base) => {
  const first = source.indexOf(left), last = source.indexOf(right, first + left.length)
  assert.ok(first >= 0 && last > first)
  return source.slice(first, last + right.length)
}
const ddl = [
  'create schema auth; create table auth.users(id uuid primary key);',
  'create table public.teams(id uuid primary key);',
  section('create table if not exists public.team_members (', '\n);', teams),
  section('create unique index if not exists team_members_one_active_team', ';', teams),
  ...['mailing_lists', 'mailing_list_records'].flatMap(table => [
    section('create table if not exists public.' + table + ' (', '\n);'),
    'alter table public.' + table + ' add primary key (id);',
  ]),
  ...['update_mailing_list_record_count', 'update_updated_at_column'].map(name =>
    section('CREATE OR REPLACE FUNCTION public.' + name + '()', '$function$;')),
  ...['update_list_record_count', 'update_mailing_lists_updated_at', 'update_mailing_list_records_updated_at'].map(name =>
    section('CREATE TRIGGER ' + name + ' ', ';')),
].join('\n')

await withDisposablePostgres(ddl, async ({ sql, connect, restart }) => {
  const permissions = () => sql(`
    select json_build_array(p.oid,p.proowner,p.prosecdef,p.proacl)
    from pg_proc p where oid='public.update_mailing_list_record_count()'::regprocedure;
    select json_build_array(oid,relowner,relacl,relrowsecurity,relforcerowsecurity)
    from pg_class where oid in ('public.mailing_lists'::regclass,'public.mailing_list_records'::regclass) order by oid;
    select count(*) from pg_policy where polrelid in ('public.mailing_lists'::regclass,'public.mailing_list_records'::regclass)`)

  const before = await permissions()
  // Refuse an ambiguous installation with two active counters. Roll it back.
  const double = section('CREATE TRIGGER update_mailing_list_record_count_trigger ', ';')
  await assert.rejects(sql('begin;\n' + double + '\n' + migration, 'ambiguous'))
  assert.equal(await sql("select count(*) from pg_trigger where tgname='update_mailing_list_record_count_trigger'"), '0')
  await sql('begin;\n' + migration + '\nrollback;', 'rollback')
  assert.equal(await sql("select to_regprocedure('public.confirm_order_upload_scope()') is null"), 't')
  assert.equal(await sql("select count(*) from pg_constraint where conname='pending_order_upload_is_inactive'"), '0')
  assert.equal(await permissions(), before)
  await sql('begin;\n' + migration + '\ncommit;', 'migration')
  assert.equal(await permissions(), before)
  await sql(checks, 'assertions')
  assert.equal(await sql('select count(*) from public.mailing_lists'), '0')

  const owner = randomUUID(), other = randomUUID(), id = randomUUID()
  await sql(`
    insert into public.mailing_lists (id,created_by,name,source_type,is_active,metadata) values
      ('${id}','${owner}','Fictional','upload',false,'{"orderUploadStage":"pending"}');
    insert into public.mailing_list_records (mailing_list_id,zip_code,data_source,metadata)
    select '${id}','00123','order_upload',jsonb_build_object('uploadRow',i) from generate_series(0,500) as i`)

  async function current() {
    const version = await sql("select metadata->>'orderUploadStage' from public.mailing_lists where id='" +
      id + "' and record_count=501 and not is_active")
    assert.match(version, /^[a-f0-9-]{36}$/)
    return version
  }
  const publish = (version, user = owner) => `
    with changed as (
      update public.mailing_lists set is_active=true,metadata=null
      where id='${id}' and created_by='${user}' and team_id is null and record_count=501
        and not is_active and source_type='upload' and metadata->>'orderUploadStage'='${version}'
      returning id
    ) select count(*) from changed`

  const original = await current()
  assert.equal(await sql(publish(original, other)), '0')
  const edit = connect('edit')
  let publication
  async function waitUntil(test) {
    for (let i = 0; i < 60; i++) {
      if (await sql(test) === '1') return
      await delay(25)
    }
    throw Error('Did not observe expected local PostgreSQL contention')
  }
  try {
    edit.input.write(`begin; update public.mailing_list_records set zip_code='00456'
      where mailing_list_id='${id}' and metadata->>'uploadRow'='500';\n`)
    await waitUntil("select count(*) from pg_stat_activity where application_name='edit' and state='idle in transaction'")
    publication = sql(publish(original), 'publish')
    await waitUntil("select count(*) from pg_stat_activity where application_name='publish' and wait_event_type='Lock'")
  } finally {
    edit.input.end('commit;\n')
    await edit.result
  }
  assert.equal(await publication, '0')
  const pending = await current()
  assert.notEqual(pending, original)
  await restart()
  assert.equal(await current(), pending)
  assert.equal(await sql(publish(original)), '0')
  // The original file is restored in this fictional stage and read in full.
  await sql(`update public.mailing_list_records set zip_code='00123'
    where mailing_list_id='${id}' and metadata->>'uploadRow'='500'`)
  const corrected = await current()
  assert.notEqual(corrected, pending)
  assert.equal(await sql(`select count(*) from public.mailing_list_records
    where mailing_list_id='${id}' and zip_code='00123'`), '501')
  assert.equal(await sql(publish(pending)), '0')
  const results = await Promise.all([sql(publish(corrected), 'first'), sql(publish(corrected), 'second')])
  assert.deepEqual(results.sort(), ['0', '1'])
  assert.equal(await sql(`select count(*) from public.mailing_lists where id='${id}' and is_active
    and metadata is null and record_count=501`), '1')
  assert.equal(await permissions(), before)
  // Check a revoked team during activation, with no change to the list itself.
  const group = randomUUID(), scoped = randomUUID()
  await sql(`
    insert into auth.users (id) values ('${owner}');
    insert into public.teams (id) values ('${group}');
    insert into public.team_members (team_id,user_id,role) values ('${group}','${owner}','member');
    insert into public.mailing_lists (id,created_by,team_id,name,source_type,is_active,metadata) values
      ('${scoped}','${owner}','${group}','Fictional team','upload',false,
       '{"orderUploadStage":"pending","orderUpload":{"version":1}}');
    insert into public.mailing_list_records (mailing_list_id,zip_code,data_source)
    values ('${scoped}','00123','order_upload')`)
  const activate = `with changed as (
    update public.mailing_lists set is_active=true,metadata=metadata-'orderUploadStage'
    where id='${scoped}' and is_active=false and record_count=1 returning id
  ) select count(*) from changed`
  const member = connect('member')
  const idle = name => "select count(*) from pg_stat_activity where application_name='" +
    name + "' and state='idle in transaction'"
  const blocked = name => "select count(*) from pg_stat_activity where application_name='" +
    name + "' and wait_event_type='Lock'"
  let membershipCheck
  try {
    member.input.write(`begin; update public.team_members set status='suspended' where user_id='${owner}';\n`)
    await waitUntil(idle('member'))
    membershipCheck = sql(activate, 'activation')
    await waitUntil(blocked('activation'))
  } finally {
    member.input.end('commit;\n')
    await member.result
  }
  assert.equal(await membershipCheck, '0')
  assert.equal(await sql(activate), '0')
  await sql("update public.team_members set status='active' where user_id='" + owner + "'")

  // Reverse the order of the two operations. After publication, ordinary
  // edits must have separate record versions and keep the list version.
  const first = connect('firstPublish')
  let laterEdit
  try {
    first.input.write('begin; ' + activate + ';\n')
    await waitUntil(idle('firstPublish'))
    laterEdit = sql(`update public.mailing_list_records set zip_code='00045',modified_by='${owner}'
      where mailing_list_id='${scoped}' returning zip_code`, 'nextEdit')
    await waitUntil(blocked('nextEdit'))
  } finally {
    first.input.end('commit;\n')
    assert.equal(await first.result, '1')
  }
  assert.equal(await laterEdit, '00045')
  const listVersion = () => sql(`select updated_at from public.mailing_lists where id='${scoped}'
    and is_active and record_count=1 and metadata='{"orderUpload":{"version":1}}'`)
  const recordVersion = () => sql(`select updated_at from public.mailing_list_records where mailing_list_id='${scoped}'`)
  const originalParent = await listVersion(), firstEdit = await recordVersion()
  assert.ok(firstEdit && originalParent)
  await sql(`update public.mailing_list_records set address_line2='Unit 4' where mailing_list_id='${scoped}'`)
  assert.notEqual(await recordVersion(), firstEdit)
  assert.equal(await listVersion(), originalParent)
  assert.equal(await permissions(), before)
  console.log('Verified single counter, retained privileges, stale holds, restart, publication, team removal and active edits')
})
