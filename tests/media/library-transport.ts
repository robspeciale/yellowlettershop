import { strict as assert } from 'node:assert'
import { NextRequest } from 'next/server'
import { type LibraryFile } from '@/lib/assets/library-contract'
import { editColumns } from '@/lib/assets/library'
import { LocalTags, LostReply } from '../tags/transport'
import { alice, bob } from '../tags/examples'
import { file } from './library-examples'

const endpoint = 'https://tags.invalid'
const listColumns = editColumns.replace(',metadata', ',tags:metadata->tags')
const problem = (status: number) => Response.json({ message: 'internal-fiction' }, { status })
type Row = Record<string, unknown>
type Page = { rows: Row[], total: number | null, start: number }
type Write = { params: URLSearchParams, body: Row }

export function record(n: number, owner = alice, changes: Partial<LibraryFile> = {}): Row {
  const { tags, ...fields } = file(n, owner, changes)
  return {
    ...fields, uploaded_by: owner, team_id: null, is_public: false, file_path: owner + '/path-for-fixture',
    file_url: 'https://invalid.invalid/path-for-fixture', original_filename: 'internal-fiction',
    metadata: { tags, private: { note: 'internal-fiction', sample: [null, 7] } },
  }
}

function project(row: Row, full: boolean) {
  const target = structuredClone(row)
  const tags = (target.metadata as Row)?.tags ?? null
  return Object.fromEntries(editColumns.split(',').map(key =>
    key === 'metadata' && !full ? ['tags', tags] : [key, target[key]]))
}

export class FileTransport {
  db = new LocalTags()
  files: Row[] = []
  revisions = 1
  calls: URLSearchParams[] = []
  writes: Write[] = []
  page?: (page: Page) => void | Response
  before?: (row: Row) => void
  after?: (row: Row) => void | Response
  single?: (row: Row) => void
  faults: unknown[] = []

  async routes() {
    // Let the installed SDK use its normal request and response handling.
    // All connections stay inside these two transports in a child process.
    const tagFetch = this.db.fetch
    this.db.fetch = async (input, init) => {
      try {
        const request = new Request(input, init)
        const url = new URL(request.url)
        assert.equal(url.origin, endpoint)
        if (url.pathname === '/rest/v1/tags') return await tagFetch(request)
        assert.equal(url.pathname, '/rest/v1/user_assets')
        const params = url.searchParams, method = request.method
        this.calls.push(params)
        assert.match(params.get('user_id') ?? '', /^eq\./)
        assert.equal(params.get('uploaded_by'), params.get('user_id'))
        assert.equal(params.get('team_id'), 'is.null')
        assert.equal(params.get('is_public'), 'eq.false')
        assert.ok(!params.has('or'))
        const matches = (row: Row) => Array.from(params).every(([key, value]) => {
          if (['select', 'order', 'offset', 'limit'].includes(key)) return true
          return value === 'is.null' ? row[key] === null : value === 'eq.' + row[key]
        })
        if (!params.has('id')) {
          assert.equal(method, 'GET')
          assert.equal(params.get('select'), listColumns)
          assert.equal(params.get('limit'), '1000')
          assert.equal(params.get('order'), 'id.asc')
          assert.match(request.headers.get('prefer') ?? '', /count=exact/)
          const all = this.files.filter(matches).sort((a, b) => String(a.id).localeCompare(String(b.id)))
          const start = Number(params.get('offset'))
          const page: Page = { start, total: all.length, rows: all.slice(start, start + 1000).map(row => project(row, false)) }
          const reply = this.page?.(page)
          if (reply) return reply
          const range = page.rows.length ? start + '-' + (start + page.rows.length - 1) : '*'
          return Response.json(page.rows, { headers: page.total === null ? {} : { 'Content-Range': range + '/' + page.total } })
        }
        assert.equal(params.get('select'), editColumns)
        assert.match(request.headers.get('accept') ?? '', /object/)
        if (method === 'GET') {
          const found = this.files.filter(matches)
          if (found.length !== 1) return problem(406)
          const receipt = project(found[0], true)
          this.single?.(receipt)
          return Response.json(receipt)
        }
        assert.equal(method, 'PATCH')
        assert.ok(params.has('updated_at'))
        const body: Row = await request.json()
        assert.ok(['metadata', 'filename'].includes(Object.keys(body).join(',')))
        this.writes.push({ params, body })
        const original = this.files.find(matches)
        if (original) this.before?.(original)
        const found = this.files.filter(matches)
        if (found.length !== 1) return problem(406)
        const updated_at = '2026-11-02T14:00:00.' + String(++this.revisions).padStart(6, '0') + '+00:00'
        const receipt = project(Object.assign(found[0], body, { updated_at }), true)
        return this.after?.(receipt) || Response.json(receipt)
      } catch (error) {
        if (error instanceof LostReply) throw error
        this.faults.push(error)
        return problem(400)
      }
    }
    await this.db.routes()
    const root = await import('@/app/api/assets/route')
    const stats = await import('@/app/api/assets/stats/route')
    const actions = { list: root.GET, stats: stats.GET, edit: root.PATCH }
    type Options = { hint?: string | null, query?: string, body?: unknown, authorization?: string }
    return async (kind: keyof typeof actions, status: number, options: Options = {}) => {
      const { hint = this.db.viewer, query = '', body, authorization } = options
      const path = '/api/assets' + (kind === 'stats' ? '/stats' : '')
      const req = new NextRequest(endpoint + path + query, {
        method: kind === 'edit' ? 'PATCH' : 'GET',
        body: typeof body === 'string' ? body : JSON.stringify(body),
        headers: { ...(hint && { 'X-YLS-Viewer': hint }), ...(authorization && { Authorization: authorization }),
          'Content-Type': 'application/json' },
      })
      const res = await actions[kind](req)
      assert.deepEqual([...this.faults, ...this.db.problems], [])
      assert.equal(res.status, status, kind + ' returned ' + res.status + ' instead of ' + status)
      assert.equal(res.headers.get('cache-control'), 'private, no-store')
      if (res.ok) assert.equal(res.headers.get('x-yls-viewer'), 'matched')
      const text = await res.text()
      assert.doesNotMatch(text, /internal-fiction|uploaded_by|original_filename|file_url|file_path|path-for-fixture|metadata|team_id/)
      if (!res.ok) assert.doesNotMatch(text, new RegExp(alice + '|' + bob + '|Design |private-note|sensitive'))
      return JSON.parse(text)
    }
  }
}
