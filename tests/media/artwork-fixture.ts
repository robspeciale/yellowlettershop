import { strict as assert } from 'node:assert'
import { randomBytes, randomUUID } from 'node:crypto'
import { PostgrestClient } from '@supabase/postgrest-js'
import type { SupabaseClient } from '@supabase/supabase-js'
import { inlineImage } from '@/lib/assets/artwork-bytes'
import { artworkColumns } from '@/lib/assets/artwork-index'
import { fileDigest, type ArtworkStore, type StoredOriginal, type Acceptance } from '@/lib/assets/artwork-store'
import { pixel } from '../designer/image-samples'
import { alice } from '../tags/examples'

export type Row = Record<string, unknown>
const duplicate = () => Response.json({ code: '23505', message: 'internal-constraint' }, { status: 409 })
export const destination = { bucket: 'private-artwork', public: false, serverOnly: true, createOnly: true }

export function upload(src = pixel, id = randomUUID()) {
  const { mime, bytes } = inlineImage(src)
  const name = mime === 'image/png' ? 'Sample #1.png' : 'Sample #2.jpeg'
  return { file: { id, name, sha256: fileDigest(bytes), mime, size: bytes.length }, bytes }
}

// Store and directory have separate lifetimes. Neither can silently update
// the other on retry. Writes are synchronous at the create-only boundary.
export class Originals implements ArtworkStore {
  objects = new Map<string, StoredOriginal>()
  receipts = new Map<string, Acceptance>()
  status: unknown = destination
  creations = 0
  acceptances = 0
  reads = 0
  afterRead?: () => void
  afterCreate?: () => void
  afterAccept?: () => void
  async inspect() { return this.status }
  async original(path: string) {
    this.reads++
    const record = structuredClone(this.objects.get(path) ?? null)
    this.afterRead?.()
    return record
  }
  async create(path: string, object: StoredOriginal) {
    if (this.objects.has(path)) return 'exists' as const
    this.objects.set(path, structuredClone(object))
    this.creations++
    this.afterCreate?.()
    return 'created' as const
  }
  async receipt(path: string) { return structuredClone(this.receipts.get(path) ?? null) }
  async accept(path: string, receipt: Acceptance) {
    if (this.receipts.has(path)) return 'exists' as const
    this.receipts.set(path, structuredClone(receipt))
    this.acceptances++
    this.afterAccept?.()
    return 'created' as const
  }
}

export class Directory {
  rows = new Map<string, Row>()
  attempts = 0
  writes = 0
  issues: unknown[] = []
  beforeInsert?: () => void
  afterInsert?: () => void
  onRead?: (result: Row[]) => Response
  fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init)
    try {
      const url = new URL(request.url)
      assert.equal(url.origin, 'https://tags.invalid')
      assert.equal(url.pathname, '/rest/v1/user_assets')
      const p = url.searchParams
      if (request.method === 'POST') {
        assert.equal(url.search, '')
        assert.doesNotMatch(request.headers.get('prefer') ?? '', /resolution=/)
        const row = await request.json()
        this.attempts++
        this.beforeInsert?.()
        if (this.rows.has(row.id)) return duplicate()
        const when = '2026-12-26T08:20:00.123456+00:00'
        this.rows.set(row.id, { ...row, created_at: when, updated_at: when })
        this.writes++
        this.afterInsert?.()
        return new Response(null, { status: 201 })
      }
      assert.equal(request.method, 'GET')
      assert.match(request.headers.get('prefer') ?? '', /count=exact/)
      assert.equal(p.get('select'), artworkColumns)
      const match = p.get('id') ?? ''
      const group = match.startsWith('in.(')
      const ids = group ? match.slice(4, -1).split(',') : [match.slice(3)]
      assert.equal(match, group ? 'in.(' + ids.join(',') + ')' : 'eq.' + ids[0])
      assert.equal(ids.length, new Set(ids).size)
      for (const id of ids) assert.match(id, /^[\da-f-]{36}$/)
      assert.equal(p.get('limit'), String(ids.length + 1))
      assert.equal(p.get('is_public'), 'eq.false')
      assert.equal(p.get('team_id'), 'is.null')
      assert.equal(p.get('user_id'), p.get('uploaded_by'))
      assert.match(p.get('user_id') ?? '', /^eq\.[\da-f-]{36}$/)
      const rows = Array.from(this.rows.values()).filter(row =>
        ids.includes(String(row.id)) && ['user_id','uploaded_by','is_public','team_id'].every(key =>
          p.get(key) === (row[key] === null ? 'is.null' : 'eq.' + row[key])))
      if (this.onRead) return this.onRead(rows)
      const size = rows.length
      const range = size ? '0-' + (size - 1) + '/' + size : '*/0'
      return Response.json(rows, { headers: { 'Content-Range': range } })
    } catch (error) {
      if (!(error instanceof Interruption)) this.issues.push(error)
      return Response.json({ message: 'internal-directory' }, { status: 503 })
    }
  }
}

export class Interruption extends Error {}
export function lost(): never { throw new Interruption('lost confirmation') }

export class Rehearsal {
  viewer: string | null = alice
  directory = new Directory()
  store = new Originals()
  now = Date.UTC(2026, 11, 26, 10)
  clock = { now: () => this.now, secret: randomBytes(32) }
  session(owner = alice) {
    const db = new PostgrestClient('https://tags.invalid/rest/v1', {
      fetch: this.directory.fetch,
    }) as unknown as SupabaseClient
    return {
      db, store: this.store, owner,
      current: async () => { if (this.viewer !== owner) throw Error('Account changed') },
    }
  }
  assertSingle() {
    assert.deepEqual(this.directory.issues, [])
    assert.equal(this.directory.writes, 1)
    assert.equal(this.directory.rows.size, 1)
    assert.equal(this.store.creations, 1)
    assert.equal(this.store.acceptances, 1)
    assert.equal(this.store.objects.size, 1)
    assert.equal(this.store.receipts.size, 1)
  }
}
