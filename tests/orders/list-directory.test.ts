import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import { createClient } from '@supabase/supabase-js'
import { readDirectory } from '@/lib/mailing-lists/manager-rows'

const id = (prefix: string, n: number) => prefix + '0000000-0000-4000-8000-' + String(n).padStart(12, '0')
const owner = id('1', 1)
const neighbor = id('1', 2)
function list(n: number) {
  return {
    id: id('2', n), name: 'Fictional list ' + n, record_count: 0,
    created_at: null, updated_at: null, created_by: n === 2 ? neighbor : owner, is_active: true,
  }
}

function link(n: number, tag = n, name = 'Autumn') {
  return {
    mailing_list_id: list(n).id, tag_id: id('3', tag),
    mailing_lists: { id: list(n).id, is_active: true },
    tag: { id: id('3', tag), name, user_id: owner, created_by: owner,
      team_id: null, visibility: 'private', is_system: false },
  }
}

type Row = ReturnType<typeof list> | ReturnType<typeof link>
type Data = { rows: unknown[]; total: number }
function mock(parents: Row[], tags: Row[],
  alter: (page: Data, links: boolean, start: number) => void = () => {}) {
  const requests: URL[] = []
  const db = createClient('https://lists.invalid', 'fictional', {
    accessToken: async () => 'fictional',
    global: { fetch: async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : input.toString())
      assert.equal(init?.method, 'GET')
      assert.equal(url.origin, 'https://lists.invalid')
      assert.match(url.pathname, /^\/rest\/v1\/mailing_list(s|_tags)$/)
      assert.match(new Headers(init?.headers).get('prefer') ?? '', /count=exact/)
      requests.push(url)
      const links = url.pathname.endsWith('_tags')
      const source = links ? tags : parents
      const start = Number(url.searchParams.get('offset'))
      const limit = Number(url.searchParams.get('limit'))
      const page = { rows: source.slice(start, start + limit), total: source.length }
      alter(page, links, start)
      const range = page.rows.length ? start + '-' + (start + page.rows.length - 1) : '*'
      return Response.json(page.rows, { headers: { 'content-range': range + '/' + page.total } })
    } },
  })
  return { db, requests }
}

describe('Verified list directory and personal labels', () => {
  it('requires a valid viewer before either request and respects a cancelled session', async () => {
    const { db, requests } = mock([], [])
    await assert.rejects(readDirectory(db, ''))
    await assert.rejects(readDirectory(db, owner, AbortSignal.abort()))
    assert.equal(requests.length, 0)
    assert.deepEqual(await readDirectory(db, owner), [])
    assert.equal(requests.length, 1)
    const controller = new AbortController()
    const delayed = mock([list(1)], [link(1)], (_, tags) => { if (tags) controller.abort() })
    await assert.rejects(readDirectory(delayed.db, owner, controller.signal))
    assert.equal(delayed.requests.length, 2)
  })

  it('pages 1,001 accessible lists and links independently with exact counts and owner filters', async () => {
    const parents = Array.from({ length: 1001 }, (_, i) => list(i))
    const links = Array.from({ length: 1001 }, (_, i) => link(i))
    const { db, requests } = mock(parents, links)
    const rows = await readDirectory(db, owner)
    assert.deepEqual(requests.map(u => u.searchParams.get('offset')), ['0', '1000', '0', '1000'])
    for (const { pathname, searchParams: p } of requests) {
      assert.equal(p.get('limit'), '1000')
      assert.doesNotMatch(p.get('select') ?? '', /metadata|file_url|criteria|description|\*/)
      if (pathname.endsWith('_tags')) {
        assert.equal(p.get('order'), 'mailing_list_id.asc,tag_id.asc')
        assert.match(p.get('select') ?? '', /mailing_lists!inner\(id,is_active\),tag:tags!inner\(/)
        assert.equal(p.get('mailing_lists.is_active'), 'eq.true')
        assert.equal(p.get('tag.user_id'), 'eq.' + owner)
        assert.equal(p.get('tag.created_by'), 'eq.' + owner)
        assert.equal(p.get('tag.team_id'), 'is.null')
        assert.equal(p.get('tag.is_system'), 'eq.false')
        assert.equal(p.get('tag.visibility'), 'eq.private')
      } else {
        assert.equal(p.get('order'), 'id.asc')
        assert.equal(p.get('is_active'), 'eq.true')
        assert.equal(p.has('created_by'), false, 'retain the accessible shared list')
        assert.doesNotMatch(p.get('select') ?? '', /tags/)
      }
    }
    assert.equal(rows.length, 1001)
    assert.ok(rows.every(row => row.tagsVerified && row.tags.length === 1))
    assert.equal(rows[2].created_by, neighbor)
    assert.deepEqual(rows[1000].tags, [{ tag: { id: id('3', 1000), name: 'Autumn' } }])
  })

  it('retains untagged lists and distinct IDs with equivalent names', async () => {
    const { db } = mock([list(1), list(2)], [link(1, 3), link(1, 4, 'AUTUMN')])
    const [first, second] = await readDirectory(db, owner)
    assert.deepEqual(first.tags.map(item => item.tag.id), [id('3', 3), id('3', 4)])
    assert.equal(second.tagsVerified, true)
    assert.deepEqual(second.tags, [])
  })

  it('withholds incomplete or stale links across both pages without implying zero matches', async () => {
    const parents = [list(1), list(2)]
    const links = Array.from({ length: 1001 }, (_, i) => link(1, i))
    for (const change of [
      (d: Data) => { d.total++ },
      (d: Data) => { d.rows.length = 0 },
      (d: Data) => { d.rows[0] = links[0] },
      (d: Data) => { d.rows[0] = link(3, 1000) },
    ]) {
      const { db } = mock(parents, links, (page, isLink, start) => { if (isLink && start) change(page) })
      const rows = await readDirectory(db, owner)
      assert.equal(rows.length, 2)
      assert.ok(rows.every(row => !row.tagsVerified && !row.tags.length))
    }
  })

  it('rejects mismatched identities, metadata and malformed rows even after a valid association', async () => {
    const original = link(2)
    for (const wrong of [
      ...[{ user_id: neighbor }, { created_by: neighbor }, { user_id: null }, { team_id: neighbor },
        { id: id('3', 9) }, { visibility: 'public' }, { is_system: true }, { name: ' ' },
        { metadata: 'Private fictional detail' }].map(value => ({ tag: { ...original.tag, ...value } })),
      { mailing_lists: { ...original.mailing_lists, is_active: false } }, { mailing_lists: link(1).mailing_lists },
      { tag: null }, { tag_id: id('3', 7) }, link(2, 1, 'Different'),
    ]) {
      const { db } = mock([list(1), list(2)], [link(1), original], (page, links) => {
        if (links) page.rows[1] = { ...original, ...wrong }
      })
      const rows = await readDirectory(db, owner)
      assert.ok(rows.every(row => !row.tagsVerified && row.tags.length === 0))
      assert.doesNotMatch(JSON.stringify(rows), /Autumn|Different|Private fictional/)
    }
  })

  it('fails the whole directory before labels on bad counts, duplicates or inactive lists', async () => {
    for (const change of [
      (d: Data) => { d.total++ },
      (d: Data) => { d.rows[1] = list(1) },
      (d: Data) => { d.rows[0] = { ...list(1), is_active: false } },
      (d: Data) => { d.rows[0] = { ...list(1), tags: [link(1)] } },
    ]) {
      const { db, requests } = mock([list(1), list(2)], [], page => change(page))
      await assert.rejects(readDirectory(db, owner))
      assert.equal(requests.length, 1)
    }
  })
})
