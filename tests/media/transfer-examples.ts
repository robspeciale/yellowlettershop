import { strict as assert } from 'node:assert'
import { counters } from '../lib/rate-limit/mock-counter'
import { NextRequest } from 'next/server'
import { artworkHeaders } from '@/lib/assets/artwork-reference'
import type { FileSession } from '@/lib/assets/library-client'
import { storedFile } from '@/lib/assets/library'
import { alice } from '../tags/examples'
import { upload, Rehearsal } from './artwork-fixture'
import { DemoLibrary } from './library-examples'

export function stub(name: string, exports: object) {
  const id = require.resolve(name)
  require.cache[id] = { id, filename: id, loaded: true, exports } as NodeModule
}

export function selected(src?: string, name?: string) {
  const { bytes, file } = upload(src)
  return new File([Uint8Array.from(bytes)], name ?? file.name, { type: file.mime })
}

export function sessionFor(test: Rehearsal, owner = alice): FileSession {
  const session = new AbortController()
  return {
    owner,
    signal: session.signal,
    end: () => session.abort(),
    token: async signal => {
      signal?.throwIfAborted()
      if (session.signal.aborted || test.viewer !== owner) {
        session.abort()
        throw Error('Changed viewer')
      }
      return 'demo-' + owner
    },
  }
}

// Share an in-memory browser origin across remounts and simultaneous tabs.
// The regular UI is locked. Nothing below can point at a real account.
export class Locks {
  readonly held = new Set<string>()
  async request<T>(key: string, options: LockOptions, run: (lock: Lock | null) => Promise<T>) {
    assert.equal(options.ifAvailable, true)
    if (this.held.has(key)) return run(null)
    this.held.add(key)
    try { return await run({ name: key, mode: 'exclusive' }) } finally { this.held.delete(key) }
  }
}

export class Memory {
  readonly values = new Map<string, string>()
  getItem(key: string) { return this.values.get(key) ?? null }
  setItem(key: string, value: string) { this.values.set(key, value) }
  removeItem(key: string) { this.values.delete(key) }
}

type Stage = 'upload' | 'permit' | 'read' | 'verify'
// The route module is imported once in this isolated test process. Bind
// its auth and directory to the currently mounted in-memory fixture.
let mounted: { local: Rehearsal, denied: () => boolean }
export class TransferTest {
  readonly local = new Rehearsal()
  readonly library = new DemoLibrary()
  readonly locks = new Locks()
  readonly storage = new Memory()
  readonly requests: Stage[] = []
  readonly operations: string[] = []
  readonly failures: unknown[] = []
  after?: (step: Stage, response: Response) => Promise<Response> | Response
  before?: (step: Stage, request: NextRequest) => void
  denied = false

  constructor() {
    this.local.now = Date.now()
    this.library.files = []
    this.library.tags = []
  }

  async start() {
    const { local, library } = this
    mounted = { local, denied: () => this.denied }
    globalThis.fetch = async () => { throw Error('An external request cannot run in this rehearsal') }
    stub('@/utils/supabase/server', { createClient: () => { throw Error('No cookie fallback') } })
    stub('@/utils/supabase/service', {
      createServiceClient: () => ({ auth: { getUser: async (value: string) => {
        const { viewer } = mounted.local
        const user = !mounted.denied() && viewer && value === 'demo-' + viewer ? { id: viewer } : null
        return { data: { user }, error: null }
      } } }),
    })
    stub('@/lib/mailing-lists/paused-routes', { callerTables: async () => mounted.local.session().db })
    const { artworkHandlers } = await import('@/lib/assets/artwork-access')
    const { limits } = counters()
    const routes = artworkHandlers({ store: local.store, clock: local.clock, limits })
    globalThis.fetch = async (url: RequestInfo | URL, init?: RequestInit) => {
      try {
        assert.equal(typeof url, 'string')
        if (url === '/api/assets' || String(url).startsWith('/api/tags?')) {
          library.owner = local.viewer
          library.files = [...local.directory.rows.entries()]
            .filter(([, row]) => row.user_id === local.viewer && row.team_id === null && row.is_public === false)
            .map(([id, row]) => {
              const fields = { ...row }
              for (const extra of ['file_path', 'file_url', 'original_filename']) delete fields[extra]
              return storedFile(local.viewer!, id, fields).file
            })
            .sort((a, b) => a.id.localeCompare(b.id))
          return await library.fetch(url, init)
        }
        const match = /^\/api\/assets\/private(?:\/(verify|[a-f0-9-]{36}))?$/.exec(String(url))
        assert.ok(match)
        assert.equal(init?.cache, 'no-store')
        assert.equal(init?.mode, 'same-origin')
        assert.equal(init?.redirect, 'error')
        assert.equal(init?.referrerPolicy, 'no-referrer')
        assert.ok(init?.signal && !init.signal.aborted)
        const request = new NextRequest('https://tags.invalid' + url, { ...init, signal: init.signal })
        assert.equal(request.headers.get('X-YLS-Viewer'), local.viewer)
        assert.equal(request.headers.get('Authorization'), 'Bearer demo-' + local.viewer)
        const context = { params: Promise.resolve({ assetId: match[1] }) }
        const action = !match[1] ? 'upload' : match[1] === 'verify' ? 'verify'
          : request.method === 'GET' ? 'read' : 'permit'
        assert.equal(request.headers.has(artworkHeaders.token), action === 'read')
        if (action === 'upload') this.operations.push(request.headers.get(artworkHeaders.id)!)
        this.requests.push(action)
        this.before?.(action, request)
        const response = await routes[action](request, context)
        if (this.after) return this.after(action, response)
        return response
      } catch (error) {
        this.failures.push(error)
        throw error
      }
    }
  }

  verify() {
    assert.deepEqual(this.local.directory.issues, [])
    assert.deepEqual(this.library.failures, [])
    assert.deepEqual(this.failures, [])
    assert.equal(this.locks.held.size, 0)
  }
}
