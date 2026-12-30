// Run with node -r ./tests/setup/register.js tests/media/library-db.mjs
// Exercise actual library reads, edits and the timestamp trigger against a new
// local PostgreSQL 17 cluster. The HTTP transport, sign-ins and files are fictional.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { setTimeout as delay } from 'node:timers/promises'
import { PostgrestClient } from '@supabase/postgrest-js'
import { withDisposablePostgres } from '../orders/disposable-postgres.mjs'

const load = createRequire(import.meta.url)
const { loadLibrary } = load('@/lib/assets/library')
const { editFile } = load('@/lib/assets/library-edit')
const { columns: tagColumns } = load('@/lib/tags/service')
const owner = randomUUID(), neighbor = randomUUID(), team = randomUUID()
const file = randomUUID(), other = randomUUID(), shared = randomUUID(), delegated = randomUUID(), published = randomUUID()
const personal = name => ({ name, id: randomUUID() })
const comma = personal('Home, East'), foreign = personal(comma.name)
const choices = [personal('Alder'), personal('Juniper')]
const duplicate = personal('Maple')
const original = ['West', '  HOME, EAST ', 'Home, West']
const metadata = { tags: original, memo: "Owner's sample", layout: { ids: [3, 0], flags: [true, null] } }
const literal = value => "'" + String(value).replaceAll("'", "''") + "'"
const migration = name => readFileSync(new URL('../../supabase/migrations/' + name + '.sql', import.meta.url), 'utf8')
  .replaceAll('\r\n', '\n')
const model = migration('20260613000000_consolidate_db1_model')
const assets = migration('20260613030000_restore_assets_versioning_tables')

function block(source, first, last) {
  const start = source.indexOf(first)
  const end = source.indexOf(last, start)
  assert.ok(start >= 0 && end > start, 'Missing definition for ' + first)
  return source.slice(start, end + last.length)
}
const table = (source, name) => block(source, 'create table if not exists public.' + name + ' (', '\n);')
const constraints = model.split('\n').filter(line =>
  line.startsWith('do $$') && /alter table public\.(tags|mailing_lists|mailing_list_tags) add constraint /.test(line))
const indexes = model.split('\n').filter(line => line.startsWith('CREATE UNIQUE INDEX IF NOT EXISTS idx_tags_'))
assert.equal(indexes.length, 2)
for (const key of ['tags_pkey', 'mailing_lists_pkey', 'mailing_list_tags_pkey',
  'mailing_list_tags_tag_id_fkey', 'mailing_list_tags_mailing_list_id_fkey']) {
  assert.ok(constraints.some(line => line.includes('add constraint ' + key + ' ')))
}
const ddl = [
  'create schema auth; create table auth.users(id uuid primary key); create table teams(id uuid primary key);',
  table(model, 'tags'), table(model, 'mailing_lists'), table(model, 'mailing_list_tags'),
  ...constraints, ...indexes, migration('20260614140000_tags_enhanced_columns'),
  table(assets, 'user_assets'), table(assets, 'asset_share_links'),
  block(assets, 'create or replace function public.set_updated_at()', 'for each row execute function public.set_updated_at();'),
].join('\n')

const seed = `
  insert into auth.users values ('${owner}'), ('${neighbor}');
  insert into teams values ('${team}');
  insert into tags(id,name,user_id,created_by) values
    ${[comma,...choices,duplicate,personal('mAPLE')].map(tag =>
      `('${tag.id}',${literal(tag.name)},'${owner}','${owner}')`).join(',')},
    ('${foreign.id}',${literal(foreign.name)},'${neighbor}','${neighbor}');
  with parent as (insert into mailing_lists(name,created_by) values ('Fictional','${owner}') returning id)
    insert into mailing_list_tags(mailing_list_id,tag_id) select id,'${comma.id}' from parent;
  insert into user_assets(id,user_id,uploaded_by,team_id,is_public,filename,original_filename,file_path,file_url,
                          file_size,file_type,mime_type,metadata)
    values ('${file}','${owner}','${owner}',null,false,'Autumn.pdf','original.pdf','${owner}/fixture.pdf',
            'fictional-only',721,'pdf','application/pdf',${literal(JSON.stringify(metadata))}),
           ('${other}','${neighbor}','${neighbor}',null,false,'Autumn.pdf','neighbor.pdf','other',null,10,'pdf','application/pdf','{}'),
           ('${shared}','${owner}','${owner}','${team}',false,'Team','Team','shared',null,0,'other','text/plain','{}'),
           ('${delegated}','${owner}','${neighbor}',null,false,'Delegate','Delegate','delegated',null,0,'other','text/plain','{}'),
           ('${published}','${owner}','${owner}',null,true,'Public','Public','published',null,0,'other','text/plain','{}');
  insert into user_assets(user_id,uploaded_by,filename,original_filename,file_path)
    select '${owner}','${owner}','Batch '||n,'Batch '||n,'batch/'||n from generate_series(1,1000) n;
  insert into asset_share_links(asset_id,share_token,is_active,created_by)
    values ('${file}','fictional-inactive',false,'${owner}')`

const base = 'id,user_id,uploaded_by,team_id,is_public,filename,file_type,mime_type,file_size,created_at,updated_at'
const origin = 'https://library.invalid'
const failures = [], writes = []
let external = 0
globalThis.fetch = async () => { external++; throw Error('Unexpected network request') }

// Require exact SDK predicates and projections before translating to SQL.
// Keep the comparison with the reviewed timestamp in the UPDATE itself.
function adapter(sql, viewer, worker = 'media_reader', loseReply = false) {
  return new PostgrestClient(origin, {
    async fetch(input, init) {
      try {
        const url = new URL(input)
        assert.equal(url.origin, origin)
        const table = url.pathname.slice(1)
        assert.ok(['tags','user_assets'].includes(table))
        const headers = new Headers(init.headers)
        const p = url.searchParams
        const update = init.method === 'PATCH'
        const single = p.has('id')
        assert.ok(update ? single && table === 'user_assets' : init.method === 'GET')
        const tags = table === 'tags'
        const scope = { user_id: 'eq.' + viewer, team_id: 'is.null' }
        if (tags) {
          assert.ok(!single)
          Object.assign(scope, { created_by: 'eq.' + viewer, visibility: 'eq.private', is_system: 'eq.false' })
        } else Object.assign(scope, { uploaded_by: 'eq.' + viewer, is_public: 'eq.false' })
        if (single) {
          assert.match(p.get('id'), /^eq\.[a-f0-9-]{36}$/)
          scope.id = p.get('id')
          assert.equal(headers.get('accept'), 'application/vnd.pgrst.object+json')
        }
        if (update) {
          assert.match(p.get('updated_at'), /^eq\.\d{4}-[0-9:T.+-]+$/)
          scope.updated_at = p.get('updated_at')
          assert.match(headers.get('prefer'), /return=representation/)
        }
        const offset = Number(p.get('offset'))
        assert.ok(Number.isSafeInteger(offset) && offset >= 0 && offset % 1000 === 0)
        const select = tags ? tagColumns : base + (single ? ',metadata' : ',tags:metadata->tags')
        const expected = { ...scope, select }
        if (!single) {
          assert.match(headers.get('prefer'), /count=exact/)
          Object.assign(expected, { offset: String(offset), limit: '1000', order: 'id.asc' })
        }
        assert.deepEqual([...p].sort(), Object.entries(expected).sort())
        const where = Object.entries(scope).map(([column, condition]) =>
          column + (condition === 'is.null' ? ' is null' : '=' + literal(condition.slice(3)))).join(' and ')
        const columns = select.replace('tags:metadata->tags', "metadata->'tags' as tags")
        assert.match(columns, /^[a-z_,'> -]+$/)
        const query = 'select ' + columns + ' from ' + table + ' where ' + where
        if (!single) {
          const page = JSON.parse(await sql(`
            with matching as (${query})
            select json_build_object('total',(select count(*) from matching),
              'rows',coalesce(json_agg(t order by id),'[]'))
            from (select * from matching order by id limit 1000 offset ${offset}) t`, worker))
          const range = page.rows.length ? offset + '-' + (offset + page.rows.length - 1) : '*'
          return Response.json(page.rows, { headers: { 'content-range': range + '/' + page.total } })
        }
        let row
        if (update) {
          const patch = JSON.parse(init.body)
          const key = Object.hasOwn(patch, 'filename') ? 'filename' : 'metadata'
          assert.deepEqual(Object.keys(patch), [key])
          const value = key === 'filename' ? patch.filename : JSON.stringify(patch.metadata)
          row = await sql(`with changed as (
            update user_assets set ${key}=${literal(value)} where ${where} returning ${columns}
          ) select row_to_json(t) from changed t`, worker)
          writes.push({ worker, saved: !!row })
          if (loseReply && row) return Response.json({ message: 'Lost receipt' }, { status: 503 })
        } else row = await sql('select row_to_json(t) from (' + query + ') t', worker)
        return row ? Response.json(JSON.parse(row))
          : Response.json({ code: 'PGRST116', message: 'No matching row' }, { status: 406 })
      } catch (error) {
        failures.push(error)
        throw error
      }
    },
  })
}

async function waitFor(sql, predicate, count) {
  const until = Date.now() + 12000
  while (Date.now() < until) {
    assert.ifError(failures[0])
    if (await sql('select count(distinct pid) from pg_stat_activity where ' + predicate) === String(count)) return
    await delay(40)
  }
  throw Error('Expected concurrent library edits did not reach the database')
}

const change = (db, expected, kind, tag) => editFile(db, owner, { expected, change: { kind, ...tag } })
async function compete({ sql, connect }, reviewed) {
  const gate = connect('library_gate')
  const done = gate.result.then(() => true, () => false)
  let competing
  try {
    gate.input.write('begin; lock table user_assets in share mode;\n')
    await waitFor(sql, "application_name='library_gate' and state='idle in transaction'", 1)
    competing = Promise.allSettled(choices.map((tag, i) =>
      change(adapter(sql, owner, 'library_writer_' + i), reviewed, 'add', tag)))
    await waitFor(sql, "application_name in ('library_writer_0','library_writer_1') and state='active' and wait_event_type='Lock'", 2)
  } finally {
    gate.input.end('commit;\n')
    assert.ok(await done)
  }
  const attempts = await competing
  assert.ifError(failures[0])
  const winner = attempts.findIndex(attempt => attempt.status === 'fulfilled')
  assert.ok(winner >= 0)
  assert.equal(attempts[1 - winner].status, 'rejected')
  assert.match(attempts[1 - winner].reason.message, /Edit unconfirmed/)
  assert.deepEqual(writes.map(entry => entry.saved).sort(), [false,true])
  const result = attempts[winner].value
  assert.notEqual(result.updated_at, reviewed.updated_at)
  assert.deepEqual(result.tags, [...original, choices[winner].name])
  return result
}

async function exercise(cluster) {
  const { sql, restart } = cluster
  await sql(seed)
  const db = adapter(sql, owner)
  const second = adapter(sql, neighbor)
  const snapshot = async () => JSON.parse(await sql(`
    select json_build_object(
      'file',(select row_to_json(a) from user_assets a where id='${file}'),
      'other',(select json_agg(a order by id) from user_assets a where id in ('${other}','${shared}','${delegated}','${published}')),
      'shares',(select json_agg(s order by id) from asset_share_links s),
      'associations',(select json_agg(m order by tag_id) from mailing_list_tags m),
      'tags',(select json_agg(t order by id) from tags t))`))
  const before = await snapshot()
  const files = await loadLibrary(db, owner)
  assert.equal(files.length, 1001)
  assert.ok(files.every(row => row.user_id === owner && ![other,shared,delegated,published].includes(row.id)))
  const reviewed = files.find(row => row.id === file)
  assert.deepEqual(reviewed.tags, original)
  assert.deepEqual(Object.keys(reviewed).sort(), [
    'created_at','file_size','file_type','filename','id','mime_type','tags','updated_at','user_id',
  ])
  const neighborFiles = await loadLibrary(second, neighbor)
  assert.deepEqual(neighborFiles.map(row => row.id), [other])
  assert.equal(neighborFiles[0].tags, null)
  await assert.rejects(change(db, neighborFiles[0], 'add', comma), /Account changed/)
  for (const id of [other,shared,delegated,published]) {
    await assert.rejects(change(db, { ...reviewed, id }, 'add', comma), /File unavailable/)
  }
  for (const tag of [foreign,duplicate,{ ...comma, name: 'HOME, EAST' }]) {
    await assert.rejects(change(db, reviewed, 'add', tag), /Tag changed/)
  }
  assert.equal(writes.length, 0)
  console.log('PASS 1,001 private files, two viewers, restricted records, duplicate and foreign tag identities')

  const winner = await compete(cluster, reviewed)
  const reread = async () => (await loadLibrary(db, owner)).find(row => row.id === file)
  assert.deepEqual(await reread(), winner)
  await assert.rejects(change(db, { ...winner, updated_at: reviewed.updated_at }, 'remove', comma), /File changed/)
  assert.deepEqual(await change(db, winner, 'add', comma), winner)
  assert.equal(writes.length, 2)
  console.log('PASS two blocked PostgreSQL updates from one revision, one winner and stale retry refused')

  const removed = await change(db, winner, 'remove', comma)
  assert.deepEqual(removed.tags, ['West','Home, West',winner.tags.at(-1)])
  assert.deepEqual(await change(db, removed, 'remove', comma), removed)
  const added = await change(db, removed, 'add', comma)
  assert.deepEqual(added.tags, [...removed.tags, comma.name])
  assert.deepEqual(await change(db, added, 'add', comma), added)
  await assert.rejects(change(db, added, 'rename', { name: 'Winter.png' }), /extension/)
  const renamed = await change(db, added, 'rename', { name: "Winter's copy.pdf" })
  assert.deepEqual(renamed, { ...added, filename: "Winter's copy.pdf", updated_at: renamed.updated_at })
  assert.notEqual(renamed.updated_at, added.updated_at)
  assert.equal(writes.length, 5)
  function expected(row) {
    return { ...before, file: { ...before.file, filename: row.filename, updated_at: row.updated_at,
      metadata: { ...metadata, tags: row.tags } } }
  }
  assert.deepEqual(await snapshot(), expected(renamed))
  console.log('PASS whole comma label, case variants, repeated edits, display rename and preserved metadata, paths and links')

  const interrupted = adapter(sql, owner, 'library_lost', true)
  await assert.rejects(change(interrupted, renamed, 'remove', comma), /Edit unconfirmed/)
  assert.deepEqual(writes.slice(5), [{ worker: 'library_lost', saved: true }])
  await restart()
  const current = await reread()
  assert.notEqual(current.updated_at, renamed.updated_at)
  assert.deepEqual(current, { ...renamed, tags: removed.tags, updated_at: current.updated_at })
  await assert.rejects(change(db, renamed, 'remove', comma), /File changed/)
  assert.deepEqual(await change(db, current, 'remove', comma), current)
  assert.equal(writes.length, 6)
  assert.deepEqual(await snapshot(), expected(current))
  assert.deepEqual(await loadLibrary(second, neighbor), neighborFiles)
  assert.equal(external, 0)
  console.log('PASS lost receipt after commit, restart, exact reread and replay with no further write')
}

try {
  await withDisposablePostgres(ddl, exercise)
} finally {
  // Supabase maps failed fetches to query errors. Never swallow a transport assertion.
  assert.ifError(failures[0])
}
