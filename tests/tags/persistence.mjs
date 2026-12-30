// Opt in with node -r ./tests/setup/register.js tests/tags/persistence.mjs
// Only a fresh disposable PostgreSQL cluster. No service endpoint, auth or policy test.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { setTimeout as delay } from 'node:timers/promises'
import { withDisposablePostgres } from '../orders/disposable-postgres.mjs'

const load = createRequire(import.meta.url)
const { addTag, updateTag, newTagId } = load('@/lib/tags/write')
const { columns, loadTags, mediaNames } = load('@/lib/tags/service')
const { fields } = load('@/lib/tags/contract')
const { countMedia } = load('@/lib/tags/directory')
const owner = randomUUID(), neighbor = randomUUID(), listId = randomUUID(), fileId = randomUUID()
const literal = value => value === null ? 'null' : "'" + String(value).replaceAll("'", "''") + "'"
const migration = name => readFileSync(new URL('../../supabase/migrations/' + name + '.sql', import.meta.url), 'utf8')
const model = migration('20260613000000_consolidate_db1_model')
const assets = migration('20260613030000_restore_assets_versioning_tables')

function table(source, name) {
  const start = source.indexOf('create table if not exists public.' + name + ' (')
  const end = source.indexOf('\n);', start)
  assert.ok(start >= 0 && end > start, 'Missing table definition for ' + name)
  return source.slice(start, end + 3)
}

// Extract the actual table definitions, keys and uniqueness rules from the
// migrations. The surrounding migrations also touch unrelated tables and roles.
const constraints = model.split(/\r?\n/).filter(line =>
  line.startsWith('do $$') && /alter table public\.(tags|mailing_lists|mailing_list_tags) add constraint /.test(line))
const indexes = model.split(/\r?\n/).filter(line => line.startsWith('CREATE UNIQUE INDEX IF NOT EXISTS idx_tags_'))
assert.equal(indexes.length, 2)
for (const key of ['tags_pkey', 'mailing_list_tags_tag_id_fkey', 'mailing_list_tags_mailing_list_id_fkey']) {
  assert.ok(constraints.some(line => line.includes('add constraint ' + key + ' ')))
}
const ddl = [
  'create schema auth; create table auth.users(id uuid primary key); create table teams(id uuid primary key);',
  'insert into auth.users values (' + literal(owner) + '),(' + literal(neighbor) + ');',
  table(model, 'tags'), table(model, 'mailing_lists'), table(model, 'mailing_list_tags'), table(assets, 'user_assets'),
  ...constraints, ...indexes, migration('20260614140000_tags_enhanced_columns'),
].join('\n')

let external = 0, inserts = 0, updates = 0
global.fetch = async () => { external++; throw Error('Unexpected network request') }

// Translate the predicates of the actual query builder calls to SQL. In
// particular a stale edit must lose at UPDATE, even after two successful reads.
function adapter(sql, worker, loseReply = false) {
  return {
    from(name) {
      assert.ok(['tags', 'user_assets'].includes(name))
      const where = []
      let projection, write, sort
      function filter(key, op, value) {
        assert.match(key, /^[a-z_]+$/)
        where.push(key + op + literal(value))
      }
      return {
        select(requested, options) {
          if (name === 'tags') {
            assert.equal(requested, columns)
            assert.match(requested, /^[a-z_,]+$/)
            projection = requested
          } else {
            assert.equal(requested, 'id,user_id,uploaded_by,team_id,is_public,tags:metadata->tags')
            projection = "id,user_id,uploaded_by,team_id,is_public,metadata->'tags' as tags"
          }
          if (!write) assert.equal(options.count, 'exact')
          return this
        },
        order(key) { assert.equal(key, 'id'); sort = key; return this },
        eq(key, value) { assert.notEqual(value, null); filter(key, '=', value); return this },
        is(key, value) { assert.equal(value, null); filter(key, ' is ', value); return this },
        async range(start, end) {
          assert.equal(sort, 'id')
          assert.equal(start, 0)
          assert.equal(end, 999)
          const source = ' from ' + name + ' where ' + where.join(' and ')
          return JSON.parse(await sql("select json_build_object('data',coalesce(json_agg(t order by id),'[]')," +
            "'count',(select count(*)" + source + ')) from (select ' + projection + source +
            ' order by id limit ' + (end - start + 1) + ' offset ' + start + ') t', worker))
        },
        insert(input) {
          assert.equal(name, 'tags')
          const keys = Object.keys(input)
          for (const key of keys) assert.match(key, /^[a-z_]+$/)
          // Map only an ID conflict to the failed insert response. Other SQL errors still fail the test.
          write = 'insert into tags (' + keys.join(',') + ') values (' +
            keys.map(key => literal(input[key])).join(',') + ') on conflict (id) do nothing'
          inserts++
          return this
        },
        update(input) {
          assert.equal(name, 'tags')
          const keys = Object.keys(input)
          assert.deepEqual(keys.sort(), ['category', 'color', 'description', 'sort_order'])
          write = 'update tags set ' + keys.map(key => key + '=' + literal(input[key])).join(',')
          updates++
          return this
        },
        async single() {
          const editing = write.startsWith('update')
          if (editing) {
            assert.deepEqual(where.map(item => item.match(/^[a-z_]+/)[0]).sort(),
              ['category', 'color', 'created_by', 'description', 'id', 'is_system', 'name', 'sort_order',
                'team_id', 'user_id', 'visibility'])
          } else assert.equal(where.length, 0)
          const statement = write + (editing ? ' where ' + where.join(' and ') : '')
          const result = await sql('with changed as (' + statement + ' returning ' + projection +
            ') select row_to_json(c) from changed c', worker)
          if (!result) return { data: null, error: { code: editing ? 'PGRST116' : '23505' } }
          if (loseReply) throw Error('Lost reply after commit')
          return { data: JSON.parse(result), error: null }
        },
      }
    },
  }
}

async function waitFor(sql, condition, count) {
  const until = Date.now() + 12000
  while (Date.now() < until) {
    if (await sql('select count(distinct pid) from pg_stat_activity where ' + condition) === String(count)) return
    await delay(40)
  }
  throw Error('Did not reach the expected concurrent tag operation')
}

async function race({ sql, connect }, operation) {
  const gate = connect('tags_gate')
  const open = gate.result.then(() => true, () => false)
  let responses
  try {
    gate.input.write('begin; lock table tags in share mode;\n')
    await waitFor(sql, "application_name='tags_gate' and state='idle in transaction'", 1)
    responses = Promise.allSettled(['tags_a', 'tags_b'].map((worker, i) => operation(adapter(sql, worker), i)))
    await waitFor(sql, "application_name in ('tags_a','tags_b') and wait_event_type='Lock' and state='active'", 2)
  } finally {
    gate.input.end('commit;\n')
    assert.ok(await open)
  }
  const attempts = await responses
  for (const attempt of attempts) {
    if (attempt.status === 'rejected') throw attempt.reason
  }
  const winners = attempts.filter(attempt => attempt.value !== null)
  assert.equal(winners.length, 1)
  return winners[0].value
}

const names = ['Maple', 'mAPLE']
const expectedId = newTagId(owner, names[0])
assert.match(expectedId, /^[a-f0-9]{8}-[a-f0-9]{4}-8[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/)
assert.equal(newTagId(owner, names[1]), expectedId)
assert.notEqual(newTagId(neighbor, names[0]), expectedId)

await withDisposablePostgres(ddl, async cluster => {
  const { sql, restart } = cluster
  const db = adapter(sql, 'tags_reader')
  const interrupted = adapter(sql, 'tags_lost', true)
  const create = name => ({ name, visibility: 'private', color: '#558866', category: 'custom', sort_order: 0 })
  const original = await race(cluster, (client, i) => addTag(client, owner, create(names[i])))
  assert.equal(inserts, 2)
  assert.equal(original.id, expectedId)
  assert.ok(names.includes(original.name))
  assert.equal(original.user_id, owner)
  assert.deepEqual(await loadTags(db, owner), [original])
  assert.equal(await sql('select count(*) from tags'), '1')
  console.log('PASS two waiting creators, one case-insensitive personal tag')

  await assert.rejects(addTag(interrupted, neighbor, create(original.name)), /Lost reply after commit/)
  const neighborRows = await loadTags(db, neighbor)
  assert.equal(neighborRows.length, 1)
  assert.equal(neighborRows[0].name, original.name)
  assert.notEqual(neighborRows[0].id, original.id)
  assert.equal(neighborRows[0].user_id, neighbor)
  const metadata = JSON.stringify({ tags: [original.name, ' MAPLE ', 'maple'], keep: 'fictional' })
  await sql('insert into mailing_lists(id,name,created_by) values (' + literal(listId) + ",'Fictional'," +
    literal(owner) + '); insert into mailing_list_tags(mailing_list_id,tag_id) values (' + literal(listId) +
    ',' + literal(original.id) + '); insert into user_assets(id,user_id,uploaded_by,filename,original_filename,' +
    'file_path,metadata) values (' + [fileId, owner, owner, 'sample.pdf', 'sample.pdf', 'fictional/sample.pdf', metadata]
      .map(literal).join(',') + ')')
  const links = () => sql("select json_build_object('list',(select row_to_json(l) from mailing_lists l)," +
    "'link',(select row_to_json(m) from mailing_list_tags m),'asset',(select row_to_json(a) from user_assets a))")
  const savedLinks = await links()
  const verifyLinks = async () => {
    assert.equal(await links(), savedLinks)
    const tags = await loadTags(db, owner)
    const [usage] = countMedia(tags, await mediaNames(db, owner))
    assert.equal(usage.id, original.id)
    assert.equal(usage.name, original.name)
    assert.equal(usage.countStatus, 'known')
    assert.equal(usage.count, 1)
    assert.deepEqual(await loadTags(db, neighbor), neighborRows)
    assert.equal(countMedia(neighborRows, await mediaNames(db, neighbor))[0].count, 0)
  }
  await verifyLinks()
  console.log('PASS independent account with the same name, one list association and one file despite repeated labels')

  const edit = description => ({ expected: fields(original), description, color: '#224466',
    category: 'campaign', sort_order: 2 })
  const edits = [edit("Reviewer's choice"), edit('Another selection')]
  assert.equal(await updateTag(db, neighbor, original.id, edits[0]), null)
  assert.equal(updates, 0)
  const winner = await race(cluster, (client, i) => updateTag(client, owner, original.id, edits[i]))
  assert.equal(updates, 2)
  assert.ok(edits.some(entry => entry.description === winner.description))
  assert.deepEqual(await loadTags(db, owner), [winner])
  await verifyLinks()
  console.log('PASS two waiting editors with one reviewed version, one accepted edit and unchanged links')

  const last = { expected: fields(winner), description: 'After review', color: '#774422',
    category: 'geography', sort_order: 3 }
  await assert.rejects(updateTag(interrupted, owner, original.id, last), /Lost reply after commit/)
  await restart()
  const saved = await loadTags(db, owner)
  assert.deepEqual(saved, [{ ...winner, description: last.description, color: last.color, category: last.category,
    sort_order: last.sort_order }])
  for (const name of names) {
    assert.equal(await addTag(db, owner, create(name)), null)
    assert.equal(await addTag(db, neighbor, create(name)), null)
  }
  for (const input of [...edits, last]) assert.equal(await updateTag(db, owner, original.id, input), null)
  assert.equal(inserts, 3)
  assert.equal(updates, 3)
  assert.equal(await sql('select count(*) from tags'), '2')
  assert.deepEqual(await loadTags(db, owner), saved)
  await verifyLinks()
  assert.equal(external, 0)
  console.log('PASS lost insert and edit replies, restart and replay with two owners and no repeat writes')
})
