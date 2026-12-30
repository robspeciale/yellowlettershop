// Run with node -r ./tests/setup/register.js tests/orders/manager-tags.mjs
// Exercise real directory reads and SQL joins in a new PostgreSQL 17 cluster.
// The transport and visible lists are simulated. No grants, role or policy changes.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { PostgrestClient } from '@supabase/postgrest-js'
import { withDisposablePostgres } from './disposable-postgres.mjs'

const load = createRequire(import.meta.url)
const { readDirectory } = load('@/lib/mailing-lists/manager-rows')
const { mapSupabaseListsToUI } = load('@/lib/mailing-lists-utils/mappers')
const owner = randomUUID(), other = randomUUID(), team = randomUUID()
const own = randomUUID(), empty = randomUUID(), shared = randomUUID(), hidden = randomUUID(), inactive = randomUUID()
const maple = randomUUID(), secondMaple = randomUUID(), oak = randomUUID()
const migration = name => readFileSync(new URL('../../supabase/migrations/' + name + '.sql', import.meta.url), 'utf8')
const model = migration('20260613000000_consolidate_db1_model')
const tables = ['mailing_lists', 'mailing_list_tags', 'tags'].map(name => {
  const start = model.indexOf('create table if not exists public.' + name + ' (')
  const end = model.indexOf('\n);', start)
  assert.ok(start >= 0 && end > start, 'Check the table definition for ' + name)
  return model.slice(start, end + 3)
})
const constraints = model.split(/\r?\n/).filter(line =>
  line.startsWith('do $$') && /alter table public\.(tags|mailing_lists|mailing_list_tags) add constraint /.test(line))
for (const name of ['mailing_lists_pkey', 'tags_pkey', 'mailing_list_tags_pkey',
  'mailing_list_tags_tag_id_fkey', 'mailing_list_tags_mailing_list_id_fkey']) {
  assert.ok(constraints.some(line => line.includes('add constraint ' + name + ' ')))
}
const indexes = model.split(/\r?\n/).filter(line => line.startsWith('CREATE UNIQUE INDEX IF NOT EXISTS idx_tags_'))
assert.equal(indexes.length, 2)
const ddl = [
  'create schema auth; create table auth.users(id uuid primary key); create table teams(id uuid primary key);',
  ...tables, ...constraints, ...indexes, migration('20260614140000_tags_enhanced_columns'),
].join('\n')

const seed = `
  insert into auth.users values ('${owner}'), ('${other}');
  insert into teams values ('${team}');
  insert into mailing_lists(id,created_by,name,record_count,is_active) values
    ('${own}','${owner}','First',31,true),
    ('${empty}','${owner}','No labels',0,true),
    ('${shared}','${other}','Joint',12,true),
    ('${hidden}','${other}','Second',21,true),
    ('${inactive}','${owner}','Withdrawn',40,false);
  insert into tags(id,user_id,created_by,name,visibility,is_system,team_id) values
    ('${maple}','${owner}','${owner}','Maple','private',false,null),
    ('${secondMaple}','${other}','${other}','Maple','private',false,null),
    ('${oak}','${owner}','${owner}','Oak','private',false,null),
    (gen_random_uuid(),'${owner}','${owner}','Shared','shared',false,null),
    (gen_random_uuid(),'${owner}','${owner}','Team','private',false,'${team}'),
    (gen_random_uuid(),'${owner}','${owner}','System','private',true,null),
    (gen_random_uuid(),'${owner}','${owner}','Unknown','unknown',false,null),
    (gen_random_uuid(),null,'${owner}','Missing owner','private',false,null),
    (gen_random_uuid(),'${owner}',null,'Missing creator','private',false,null),
    (gen_random_uuid(),'${owner}','${other}','Other creator','private',false,null),
    (gen_random_uuid(),'${other}','${owner}','Other owner','private',false,null);
  insert into mailing_list_tags(mailing_list_id,tag_id) select '${shared}',id from tags;
  insert into mailing_list_tags(mailing_list_id,tag_id) values
    ('${own}','${maple}'),('${own}','${secondMaple}'),('${hidden}','${secondMaple}'),
    ('${hidden}','${maple}'),('${inactive}','${maple}');
  with extra as (
    insert into mailing_lists(name,created_by)
    select 'Batch ' || i, '${owner}' from generate_series(1,998) i returning id
  ) insert into mailing_list_tags(mailing_list_id,tag_id) select id,'${maple}' from extra
`

// Verify every SDK predicate before translating it. The same active-list scope
// applies to both reads. The shared list deliberately belongs to another viewer.
const listColumns = 'id,name,record_count,is_active,created_at,created_by,updated_at'
const tagColumns = 'id,name,user_id,created_by,team_id,visibility,is_system'
const linkColumns = 'mailing_list_id,tag_id,mailing_lists!inner(id,is_active),tag:tags!inner(' + tagColumns + ')'
const origin = 'https://manager.invalid'
let external = 0
globalThis.fetch = async () => { external++; throw Error('Unexpected network request') }

async function directory(sql, viewer, beforeSecondLinks) {
  const pages = { mailing_lists: [], mailing_list_tags: [] }
  let failure
  const db = new PostgrestClient(origin, {
    async fetch(url, init) {
      try {
        const target = new URL(url)
        assert.equal(target.origin, origin)
        assert.equal(init.method, 'GET')
        assert.ok(init.signal && !init.signal.aborted)
        assert.equal(new Headers(init.headers).get('prefer'), 'count=exact')
        const table = target.pathname.slice(1)
        assert.ok(Object.hasOwn(pages, table))
        const links = table === 'mailing_list_tags'
        const offset = pages[table].length * 1000
        const expected = {
          order: links ? 'mailing_list_id.asc,tag_id.asc' : 'id.asc',
          limit: '1000', offset: String(offset), select: links ? linkColumns : listColumns,
          ...(links ? {
            'mailing_lists.is_active': 'eq.true', 'tag.user_id': 'eq.' + viewer,
            'tag.created_by': 'eq.' + viewer, 'tag.team_id': 'is.null',
            'tag.visibility': 'eq.private', 'tag.is_system': 'eq.false',
          } : { is_active: 'eq.true' }),
        }
        assert.deepEqual([...target.searchParams].sort(), Object.entries(expected).sort())
        if (links && offset === 1000) await beforeSecondLinks?.()
        const visible = `l.is_active = true and (l.created_by = '${viewer}' or l.id = '${shared}')`
        const query = links ? `
          select m.mailing_list_id,m.tag_id,json_build_object('id',l.id,'is_active',l.is_active) as mailing_lists,
            row_to_json(t) as tag
          from mailing_list_tags m join mailing_lists l on l.id=m.mailing_list_id
          join (select ${tagColumns} from tags) t on t.id=m.tag_id
          where ${visible} and t.user_id='${viewer}' and t.created_by='${viewer}' and t.team_id is null
            and t.visibility='private' and t.is_system=false
        ` : `select ${listColumns} from mailing_lists l where ${visible}`
        const order = links ? 'mailing_list_id,tag_id' : 'id'
        const page = JSON.parse(await sql(`
          with matching as (${query})
          select json_build_object('total',(select count(*) from matching),
            'rows',coalesce(json_agg(p order by ${order}),'[]'))
          from (select * from matching order by ${order} limit 1000 offset ${offset}) p`))
        pages[table].push([page.rows.length, page.total])
        const range = page.rows.length ? offset + '-' + (offset + page.rows.length - 1) : '*'
        return Response.json(page.rows, { headers: { 'content-range': range + '/' + page.total } })
      } catch (error) {
        // The SDK maps transport failures to responses. Keep assertion failures visible.
        failure = error
        throw error
      }
    },
  })
  try {
    const rows = await readDirectory(db, viewer)
    return { rows, pages }
  } finally {
    assert.ifError(failure)
  }
}

const tags = (rows, id) => rows.find(row => row.id === id).tags.map(entry => entry.tag).sort((a, b) =>
  a.name.localeCompare(b.name))
const allLists = [[1000,1001],[1,1001]]
const firstMaple = { id: maple, name: 'Maple' }
const otherMaple = { id: secondMaple, name: 'Maple' }
const unchanged = sql => sql(`
  select json_build_object(
    'lists',(select json_agg(l order by id) from mailing_lists l),
    'links',(select json_agg(m order by mailing_list_id,tag_id) from mailing_list_tags m))`)

await withDisposablePostgres(ddl, async ({ sql, restart }) => {
  await sql(seed)
  const stored = await unchanged(sql)
  const first = await directory(sql, owner)
  assert.deepEqual(first.pages, { mailing_lists: allLists, mailing_list_tags: allLists })
  assert.equal(first.rows.length, 1001)
  assert.ok(first.rows.every(row => row.tagsVerified && row.id !== inactive && row.id !== hidden))
  assert.deepEqual(tags(first.rows, own), [firstMaple])
  assert.deepEqual(tags(first.rows, empty), [])
  assert.deepEqual(tags(first.rows, shared), [firstMaple, { id: oak, name: 'Oak' }])
  assert.equal(first.rows.find(row => row.id === shared).created_by, other)
  const mapped = mapSupabaseListsToUI(first.rows)
  assert.equal(mapped.find(row => row.id === own).recordCount, 31)
  assert.equal(mapped.flatMap(row => row.tags).length, 1001)
  assert.ok(mapped.filter(row => row.name.startsWith('Batch ')).every(row =>
    row.tags.length === 1 && row.tags[0].id === maple))
  const neighbor = await directory(sql, other)
  assert.deepEqual(neighbor.pages, { mailing_lists: [[2,2]], mailing_list_tags: [[2,2]] })
  assert.ok(neighbor.rows.every(row => row.tagsVerified))
  assert.deepEqual(tags(neighbor.rows, shared), [otherMaple])
  assert.deepEqual(tags(neighbor.rows, hidden), [otherMaple])
  console.log('PASS two viewers, shared and inactive lists, 1,001 active lists and 1,001 verified private links')

  const interrupted = await directory(sql, owner, () =>
    sql(`update tags set visibility='shared' where id='${oak}'`))
  assert.deepEqual(interrupted.pages.mailing_list_tags, [[1000,1001],[0,1000]])
  assert.equal(interrupted.rows.length, 1001)
  assert.ok(interrupted.rows.every(row => !row.tagsVerified && !row.tags.length))
  const fresh = await directory(sql, owner)
  assert.deepEqual(fresh.pages, { mailing_lists: allLists, mailing_list_tags: [[1000,1000]] })
  assert.ok(fresh.rows.every(row => row.tagsVerified))
  assert.deepEqual(tags(fresh.rows, shared), [firstMaple])
  assert.equal(await unchanged(sql), stored)
  console.log('PASS changed link total holds all tag results and preserves lists until a fresh read')

  await restart()
  assert.deepEqual(await directory(sql, owner), fresh)
  assert.deepEqual(await directory(sql, other), neighbor)
  assert.equal(await unchanged(sql), stored)
  assert.equal(external, 0)
  console.log('PASS both viewers revalidated after restart with unchanged list records and link identities')
})
