import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { senderRow, senderSelection } from './sender-card.fixture'
import { mock } from 'node:test'
import { NextRequest } from 'next/server'
import { describe, it } from 'mocha'
import { register } from 'tsconfig-paths'

// Never replace sessions, storage or time in the shared Mocha process.
if (require.main === module) {
  void exercise().catch(error => { console.error(error); process.exitCode = 1 })
} else {
  describe('Temporary customer preview links', () => {
    it('checks fresh ownership, file identity and the exact 30-minute limit for both kinds', function () {
      this.timeout(60000)
      const result = execFileSync(process.execPath, ['-r', './tests/setup/register.js', __filename], {
        timeout: 55000, encoding: 'utf8', windowsHide: true, stdio: 'pipe',
      })
      assert.match(result, /Both temporary preview types passed/)
    })
  })
}

async function exercise() {
  global.fetch = async () => { throw Error('No network in this test') }
  const owner = randomUUID()
  const other = randomUUID()
  const id = randomUUID()
  const created = Date.UTC(2027, 0, 1, 23, 45)
  const expires = created + 1_800_000
  let now = created
  let user: string | null = owner
  let path = ''
  let failure = ''
  let changes: Record<string, unknown> = {}
  const lookups: string[] = []
  const downloads: string[] = []
  const pdf = '%PDF-1.7\nFICTIONAL PREVIEW'
  const digest = (s: string) => createHash('sha256').update(s).digest('hex')
  const contactCard = senderSelection(owner, randomUUID())
  const state = { contactCard }, stamp = new Date(created).toISOString()
  const revision = digest(JSON.stringify(state, (_, v) => v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v))
  const draftId = randomUUID()
  const tables: Record<string, Record<string, unknown>> = {
    checkout_reviews: { owner_id: owner, draft_id: draftId, preview_id: id, draft_revision: stamp,
      draft_hash: revision, pdf_hash: digest(pdf), page_count: 2, quote_revision: digest('quote'),
      amount_cents: 165, issued_at: stamp, expires_at: new Date(expires).toISOString(), approval_id: null, approved_at: null },
    order_drafts: { user_id: owner, id: draftId, status: 'active', updated_at: stamp,
      expires_at: new Date(expires + 1).toISOString(), order_state: state },
    contact_cards: senderRow(contactCard.contactCardData),
  }
  function from(name: string) {
    const row = tables[name]
    assert.ok(row)
    let found = true
    return { select() { return this }, eq(field: string, value: string) { found &&= row[field] === value; return this },
      maybeSingle() { return { data: found ? structuredClone(row) : null, error: null } } }
  }
  const files = {
    info(name: string) {
      lookups.push(name)
      if (failure === 'offline') throw Error('private detail')
      if (failure === 'info') return { error: { statusCode: '500' } }
      if (name !== path) return { error: { status: 400, statusCode: '404' } }
      return { data: {
        name, bucketId: 'design-previews', createdAt: new Date(created).toISOString(),
        metadata: { ylsPreview: 'temporary-v1' }, ...changes,
      } }
    },
    download(name: string) {
      downloads.push(name)
      if (failure === 'slow') now = expires
      const type = failure === 'mime' ? 'text/html' : 'application/pdf'
      return {
        data: new Blob([failure === 'bytes' ? 'wrong' : pdf], { type }),
        error: failure === 'download' ? Error('private detail') : null,
      }
    },
  }
  const auth = { getUser: () => ({ data: { user: user ? { id: user } : null } }) }
  const storage = { from(bucket: string) { assert.equal(bucket, 'design-previews'); return files } }
  function stub(name: string, exports: unknown) {
    const key = require.resolve(name)
    require.cache[key] = { id: key, filename: key, loaded: true, exports } as NodeModule
  }
  stub('@/utils/supabase/server', { createClient: () => ({ auth }) })
  stub('@/utils/supabase/service', { createClient: () => ({ storage, from }) })
  stub('@/lib/orders/proof-storage', { PROOF_BUCKET: 'design-previews' })
  register({
    baseUrl: process.cwd(), paths: { '@/*': ['./*'], 'server-only': ['node_modules/next/dist/compiled/server-only/empty.js'] },
  })
  const { readTemporaryPreview } = await import('@/lib/orders/temporary-preview')
  mock.method(Date, 'now', () => now)
  for (const kind of ['designer', 'checkout'] as const) {
    const GET = readTemporaryPreview(kind)
    const base = 'http://localhost' + (kind === 'designer' ? '/api/design/preview' : '/api/orders/proof')
    path = owner + (kind === 'designer' ? '/' : '/proofs/') + id + '.pdf'
    const params = '?id=' + id
    async function read(status: number, query = params, headers = {}) {
      const response = await GET(new NextRequest(base + query, { headers }), {})
      assert.equal(response.status, status)
      assert.equal(response.headers.has('location'), false)
      const body = await response.text()
      if (status === 200) {
        assert.equal(body, pdf)
        assert.equal(response.headers.get('content-type'), 'application/pdf')
        assert.equal(response.headers.get('cache-control'), 'private, no-store')
        assert.equal(response.headers.get('referrer-policy'), 'no-referrer')
        assert.equal(response.headers.get('cross-origin-resource-policy'), 'same-origin')
        assert.equal(response.headers.get('x-content-type-options'), 'nosniff')
        assert.equal(downloads.at(-1), path)
      } else {
        assert.ok(!body.includes(owner))
        assert.doesNotMatch(body, /%PDF|storage|private detail|token=|proofs\//i)
      }
    }
    now = created
    await read(200)
    tables.contact_cards.company = 'Different sender'
    await read(kind === 'checkout' ? 404 : 200)
    tables.contact_cards.company = contactCard.contactCardData.company
    tables.checkout_reviews.pdf_hash = digest('Other bytes')
    await read(kind === 'checkout' ? 404 : 200)
    tables.checkout_reviews.pdf_hash = digest(pdf)
    user = other
    await read(404)
    assert.equal(lookups.at(-1), path.replace(owner, other))
    const start = lookups.length
    user = null
    await read(401)
    user = owner
    await read(401, params, { authorization: 'invalid' })
    for (const query of ['', '?id=bad', '?id=../' + id, '?id=order-' + id, '?id=' + id + '.pdf',
      params + '&id=' + id, params + '&userId=' + owner, params + '&expires=9999999999999',
      params + '&path=' + path, params + '&token=legacy']) await read(404, query)
    assert.equal(lookups.length, start)
    // An old proof or unknown key may not stand in for a protected receipt.
    for (const ylsPublication of [null, 'partial', 'f'.repeat(64)]) {
      changes = { metadata: { ylsPreview: 'temporary-v1', ylsPublication } }
      await read(404)
    }
    changes = {}
    const initial = downloads.length
    for (changes of [{ createdAt: 'invalid' }, { createdAt: undefined }, { bucketId: 'other' },
      { name: path.replace(owner, other) }, { metadata: {} }, { metadata: { ylsPreview: 'other' } }]) {
      await read(404)
    }
    changes = {}
    for (now of [created - 1, expires, expires + 1, expires + 86400000]) await read(404)
    assert.equal(downloads.length, initial)
    now = expires - 1
    await read(200)
    now = expires
    await read(404)
    assert.equal(downloads.length, initial + 1)
    now = expires - 1
    failure = 'slow'
    await read(404)
    assert.equal(downloads.length, initial + 2)
    now = created
    for (failure of ['offline', 'info', 'download', 'mime', 'bytes']) await read(503)
    failure = ''
  }
  console.log('Both temporary preview types passed')
}
