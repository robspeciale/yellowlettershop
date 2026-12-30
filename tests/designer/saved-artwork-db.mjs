// Disposable PostgreSQL storage check. No listener, Supabase connection or
// access grants. The route fixture separately exercises the client filters.
import { spawnSync } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, basename } from 'node:path'
import { strict as assert } from 'node:assert'

const migration = readFileSync(new URL('../../supabase/migrations/20260613000000_consolidate_db1_model.sql', import.meta.url), 'utf8')
const definition = migration.match(/create table if not exists public\.saved_designs \([\s\S]*?\r?\n\);/)?.[0]
const primary = migration.match(/alter table public\.saved_designs add constraint saved_designs_pkey PRIMARY KEY \(id\);/)?.[0]
assert.ok(definition && primary && !/\b(?:grant|drop|alter|truncate)\b/i.test(definition), 'Review saved design schema')
const root = realpathSync(tmpdir())
const scratch = realpathSync(mkdtempSync(join(root, 'yls-artwork-')))
const data = join(scratch, 'cluster')
const identity = randomUUID(), owner = randomUUID(), other = randomUUID()
const env = {}
for (const key of ['PATH', 'SystemRoot', 'ComSpec', 'TEMP', 'TMP', 'TMPDIR', 'WINDIR']) {
  if (process.env[key]) env[key] = process.env[key]
}

function run(file, args, input) {
  const command = spawnSync(file, args, { cwd: scratch, input, env, windowsHide: true, encoding: 'utf8', timeout: 90000 })
  if (command.error) throw Error(file + ' failed to run ' + command.error.code)
  if (command.status !== 0 || /\b(?:FATAL|ERROR|PANIC):/i.test(command.stderr)) {
    throw Error(file + ' failed ' + command.status + ' ' + command.stderr.split('\n').filter(x => /error|failed|fatal|panic/i.test(x)).slice(0, 2).join(' ').slice(0, 300))
  }
  return command.stdout
}

// Send a single line per statement to each fresh standalone backend.
// Never start pg_ctl or inherit the regular project's connection settings.
function query(sql, check) {
  const input = sql.trim().replace(/\s*\r?\n\s*/g, ' ') + '\n'
  const result = run('postgres', ['--single', '-D', data, 'postgres'], input)
  assert.ok(result.includes(check), 'Missing database check ' + check)
}

try {
  const seed = join(scratch, 'bootstrap')
  writeFileSync(seed, randomBytes(32).toString('hex') + '\n', { flag: 'wx', mode: 0o600 })
  run('initdb', ['-D', data, '--no-locale', '--encoding=UTF8', '--username=fictional_editor',
    '--auth=scram-sha-256', '--pwfile', seed, '--set', 'listen_addresses=', '--set', 'unix_socket_directories=',
    '--set', 'log_min_error_statement=panic'], '')

  // The baseline uses uuid-ossp. These fixture IDs are supplied explicitly.
  query(`
    create function public.uuid_generate_v4() returns uuid language sql as 'select gen_random_uuid()';
    ${definition} ${primary}
    insert into saved_designs (id,user_id,name,design_data)
    values ('${identity}','${owner}','Synthetic design',
      '{"formatId":"postcard_4x6","orientation":"landscape","pages":{"front":[],"back":[]},"updatedAt":"2026-12-20T01:00:00.000Z"}');
    select 'created_once' as answer;
  `, 'created_once')
  query(`
    do $$
    declare hits integer;
    begin
      update saved_designs set name='wrong owner'
        where id='${identity}' and user_id='${other}' and design_data->>'updatedAt'='2026-12-20T01:00:00.000Z';
      get diagnostics hits = row_count;
      if hits <> 0 then raise exception 'Owner mismatch'; end if;
      update saved_designs set design_data=jsonb_set(design_data,'{updatedAt}','"2026-12-21T10:00:00.000Z"')
        where id='${identity}' and user_id='${owner}' and design_data->>'updatedAt'='2026-12-20T01:00:00.000Z';
      get diagnostics hits = row_count;
      if hits <> 1 then raise exception 'Expected one edit'; end if;
    end $$;
    select 'updated_once' as answer;
  `, 'updated_once')
  query(`
    do $$
    declare hits integer;
    begin
      begin
        insert into saved_designs (id,user_id,name,design_data)
         values ('${identity}','${owner}','Replay','{}');
        raise exception 'Creation replay inserted a duplicate';
      exception when unique_violation then null;
      end;
      update saved_designs set name='stale'
        where id='${identity}' and user_id='${owner}' and design_data->>'updatedAt'='2026-12-20T01:00:00.000Z';
      get diagnostics hits = row_count;
      if hits <> 0 then raise exception 'Replayed edit crossed revisions'; end if;
    end $$;
    select 'persisted_after_restart' from saved_designs
     where id='${identity}' and user_id='${owner}' and name='Synthetic design'
     and design_data->>'formatId'='postcard_4x6' and design_data->>'orientation'='landscape'
     and design_data->>'updatedAt'='2026-12-21T10:00:00.000Z'
     and jsonb_typeof(design_data->'pages'->'back')='array'
     and (select count(*) from saved_designs) = 1;
  `, 'persisted_after_restart')
} finally {
  const resolved = realpathSync(scratch)
  if (dirname(resolved) !== root || resolved !== scratch || !/^yls-artwork-[a-zA-Z0-9]{6}$/.test(basename(scratch))) {
    throw Error('Unexpected scratch directory. No cleanup attempted.')
  }
  rmSync(resolved, { recursive: true, maxRetries: 3 })
}
console.log('Verified one local artwork row, owner filter, JSON revision, restart and cleanup')
