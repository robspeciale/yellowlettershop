// Run with node -r ./tests/setup/register.js tests/media/artwork-db.mjs
// Two independent, disposable PostgreSQL instances. The first holds a
// fictional immutable object store. The second exercises user_assets.
// No external SDK transport, provider, permission changes or real files.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { randomBytes, randomUUID } from 'node:crypto'
import { PostgrestClient } from '@supabase/postgrest-js'
import { withDisposablePostgres } from '../orders/disposable-postgres.mjs'

const load = createRequire(import.meta.url)
const { saveOriginal, openOriginal, permitOriginal, resolveArtwork } = load('@/lib/assets/private-artwork')
const { artworkColumns, checkArtworkSet } = load('@/lib/assets/artwork-index')
const { upload, destination } = load('./artwork-fixture')
const { imageData } = load('../designer/image-samples')
const owner = randomUUID(), neighbor = randomUUID()
const clock = { now: () => Date.now(), secret: randomBytes(32) }
const origin = 'https://artwork.invalid'
const literal = value => "'" + String(value).replaceAll("'", "''") + "'"
const schema = readFileSync(new URL('../../supabase/migrations/20260613030000_restore_assets_versioning_tables.sql',
  import.meta.url), 'utf8').replaceAll('\r\n', '\n')
function part(first, last) {
  const a = schema.indexOf(first)
  const b = schema.indexOf(last, a)
  assert.ok(a >= 0 && b > a)
  return schema.slice(a, b + last.length)
}
const ddl = [
  'create schema auth; create table auth.users(id uuid primary key);',
  part('create table if not exists public.user_assets (', '\n);'),
  part('create or replace function public.set_updated_at()', 'for each row execute function public.set_updated_at();'),
  'insert into auth.users values (' + literal(owner) + '), (' + literal(neighbor) + ');',
].join('\n')
const objectSchema = 'create table originals(path text primary key, body jsonb not null);' +
  'create table receipts(path text primary key, body jsonb not null);'
const issues = []
let external = 0
globalThis.fetch = async () => { external++; throw Error('No external requests') }

// Simulate append-only storage. The object and its metadata are inseparable.
// Installation and effectiveness of a hosted bucket policy are not tested.
function storage(sql, failure) {
  async function insert(table, path, value) {
    const id = await sql('insert into ' + table + ' values (' + literal(path) + ', ' +
      literal(JSON.stringify(value)) + ') on conflict do nothing returning path', 'artwork_store')
    if (id && failure === table) throw Error('Interrupted ' + table)
    return id ? 'created' : 'exists'
  }
  async function read(table, path) {
    const data = await sql('select body::text from ' + table + ' where path=' + literal(path), 'artwork_read')
    return data ? JSON.parse(data) : null
  }
  return {
    async inspect() { return destination },
    async original(path) {
      const saved = await read('originals', path)
      return saved && { ...saved, bytes: Buffer.from(saved.bytes, 'base64') }
    },
    create(path, record) {
      return insert('originals', path, { ...record, bytes: Buffer.from(record.bytes).toString('base64') })
    },
    receipt: path => read('receipts', path),
    accept: (path, receipt) => insert('receipts', path, receipt),
  }
}

function client(sql, viewer, failure) {
  return new PostgrestClient(origin, {
    async fetch(input, init) {
      try {
        const url = new URL(input)
        assert.equal(url.origin, origin)
        assert.equal(url.pathname, '/user_assets')
        const p = url.searchParams
        if (init.method === 'POST') {
          assert.equal(p.size, 0)
          const row = JSON.parse(init.body)
          const keys = ['id','user_id','uploaded_by','team_id','is_public','filename','original_filename',
            'file_type','mime_type','file_size','file_url','file_path','metadata']
          assert.deepEqual(Object.keys(row).sort(), [...keys].sort())
          assert.equal(row.user_id, viewer)
          assert.equal(row.uploaded_by, viewer)
          assert.equal(row.file_url, null)
          assert.equal(row.is_public, false)
          assert.equal(row.team_id, null)
          const cols = keys.join(',')
          const inserted = await sql('insert into user_assets (' + cols + ') select ' + cols +
            ' from jsonb_populate_record(null::user_assets,' + literal(JSON.stringify(row)) +
            ') on conflict do nothing returning id', 'artwork_index')
          if (!inserted) return Response.json({ code: '23505' }, { status: 409 })
          if (failure === 'indexed') return Response.json({ message: 'No reply' }, { status: 503 })
          return new Response(null, { status: 201 })
        }
        assert.equal(init.method, 'GET')
        const id = p.get('id')
        const many = id.startsWith('in.(')
        const ids = many ? id.slice(4, -1).split(',') : [id.slice(3)]
        assert.equal(id, many ? 'in.(' + ids.join(',') + ')' : 'eq.' + ids[0])
        for (const value of ids) assert.match(value, /^[\da-f-]{36}$/)
        assert.equal(new Set(ids).size, ids.length)
        const limit = ids.length + 1
        const expected = { select: artworkColumns, limit: String(limit), user_id: 'eq.' + viewer, uploaded_by: 'eq.' + viewer,
          team_id: 'is.null', is_public: 'eq.false', id }
        assert.deepEqual([...p].sort(), Object.entries(expected).sort())
        assert.match(new Headers(init.headers).get('prefer') ?? '', /count=exact/)
        const rows = await sql('select coalesce(json_agg(t),\'[]\') from (select ' + artworkColumns +
          ' from user_assets where user_id=' + literal(viewer) + ' and uploaded_by=' + literal(viewer) +
          ' and team_id is null and not is_public and id in (' + ids.map(literal).join(',') +
          ') order by id desc limit ' + limit + ') t', 'artwork_select')
        const records = JSON.parse(rows)
        const size = records.length
        const range = size ? '0-' + (size - 1) + '/' + size : '*/0'
        return Response.json(records, { headers: { 'Content-Range': range } })
      } catch (error) {
        issues.push(error)
        return Response.json({ message: 'Invalid simulation' }, { status: 400 })
      }
    },
  })
}

await withDisposablePostgres(objectSchema, async objects => {
  const scope = (db, failure, viewer = owner) => ({
    db: client(db.sql, viewer, failure), store: storage(objects.sql, failure), owner: viewer,
    current: async () => { assert.ok(viewer === owner || viewer === neighbor) },
  })
  const sample = upload()
  const { file, bytes } = sample
  const count = () => objects.sql("select (select count(*) from originals)||':'||(select count(*) from receipts)")
  await withDisposablePostgres(ddl, async db => {
    const save = failure => saveOriginal(scope(db, failure), file, bytes)
    await assert.rejects(save('originals'), /Interrupted originals/)
    assert.equal(await count(), '1:0')
    assert.equal(await db.sql('select count(*) from user_assets'), '0')
    await objects.restart()
    await assert.rejects(save('indexed'), /index unavailable/)
    assert.equal(await db.sql('select count(*) from user_assets'), '1')
    await db.restart()
    await assert.rejects(save('receipts'), /Interrupted receipts/)
    assert.equal(await count(), '1:1')
    await db.restart()
    await objects.restart()
    const saved = await save()
    assert.deepEqual((await resolveArtwork(scope(db), saved.artwork)).bytes, Uint8Array.from(bytes))
    await assert.rejects(resolveArtwork(scope(db, undefined, neighbor), saved.artwork))
    const permit = await permitOriginal(scope(db), saved.file, clock)
    await db.sql("update user_assets set filename='Edited.png',metadata=metadata||" +
      literal(JSON.stringify({ tags: ['Test, label'] })) + '::jsonb where id=' + literal(file.id))
    await assert.rejects(openOriginal(scope(db), file.id, permit.token, clock))
    const edited = await save()
    assert.equal(edited.file.filename, 'Edited.png')
    assert.deepEqual(edited.file.tags, ['Test, label'])
    assert.notEqual(edited.file.updated_at, saved.file.updated_at)
    assert.equal(await count(), '1:1')
    console.log('PASS lost file, index and receipt replies, independent restarts, owner check and preserved edits')
    const b = upload(), c = upload(await imageData(24, 12), b.file.id)
    const race = await Promise.allSettled([b,c].map(i => saveOriginal(scope(db), i.file, i.bytes)))
    assert.equal(race.filter(r => r.status === 'fulfilled').length, 1)
    const winner = race[0].status === 'fulfilled' ? b : c
    const responses = await Promise.all([1,2].map(() => saveOriginal(scope(db), winner.file, winner.bytes)))
    assert.deepEqual(responses[0], responses[1])
    const d = upload()
    const identical = await Promise.all([1,2].map(() => saveOriginal(scope(db), d.file, d.bytes)))
    assert.deepEqual(identical[0], identical[1])
    assert.equal(await db.sql('select count(*) from user_assets'), '3')
    assert.equal(await count(), '3:3')
    assert.deepEqual(issues, [])
    const set = new Map([saved, ...responses, ...identical].map(({ artwork }) => [artwork.id, artwork]))
    assert.equal(set.size, 3)
    const verify = (viewer = owner) => checkArtworkSet(scope(db, undefined, viewer).db, viewer, set)
    await verify()
    await assert.rejects(verify(neighbor))
    set.set(file.id, { ...saved.artwork, sha256: 'd'.repeat(64) })
    await assert.rejects(verify())
    set.set(file.id, saved.artwork)
    await db.sql('update user_assets set is_public = true where id=' + literal(d.file.id))
    await assert.rejects(verify())
    await db.sql('update user_assets set is_public = false where id=' + literal(d.file.id))
    await db.restart()
    await verify()
    assert.deepEqual(issues, [])
    console.log('PASS exact three-file proof snapshot, wrong owner, changed checksum, partial access and restored access')
    console.log('PASS competing byte and matching uploads, three distinct files and three immutable receipts')
  })
  await withDisposablePostgres(ddl, async earlier => {
    await assert.rejects(saveOriginal(scope(earlier), file, bytes))
    assert.equal(await earlier.sql('select count(*) from user_assets'), '0')
    assert.equal(await count(), '3:3')
    console.log('PASS empty restored directory held for review without a second write')
  })
})
assert.equal(external, 0)
assert.deepEqual(issues, [])
