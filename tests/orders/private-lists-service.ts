// Used only by the isolated local browser bundle and its test process.
// The replacement service has no network fallback or application credentials.
type Account = 'A' | 'B'
type Person = { id: string }
type Session = { user: Person; access_token: string }
type Observer = (event: string, session: Session | null) => void
type Reply = 'normal' | 'other-list' | 'duplicate' | 'missing-count' | 'wrong-count' | 'denied' | 'missing-list' | 'partial-history' | 'hidden-history' | 'foreign-history' | 'lost-save' | 'lost-before-save' | 'parent-changed' | 'partial-links' | 'foreign-link'
const observers = new Set<Observer>()
const listeners = new Map<string, () => void>()
let active: Account | null = null
let reply: Reply = 'normal'
const version = '2026-01-01T00:00:00Z'
const id = (account: Account, number: number) =>
  '00000000-0000-4000-8000-' + account.toLowerCase() + String(number).padStart(11, '0')

const names = { A: ['Amber', 'Apricot'], B: ['Birch', 'Bluebell'] }
function sample(account: Account) {
  const tag = { id: id(account, 90), name: account === 'A' ? 'Autumn' : 'Spring' }
  const lists = names[account].map((name, i) => ({
    id: id(account, i + 1), created_by: id(account, 0), name, record_count: i ? 1 : 21,
    is_active: true, created_at: version, updated_at: version, tags: [{ tag }],
  }))
  const records = lists.flatMap((list, i) => Array.from({ length: list.record_count }, (_, n) => ({
    id: id(account, (i + 1) * 100 + n), mailing_list_id: list.id, status: n === 1 ? 'doNotContact' : 'active',
    created_at: version, updated_at: version, first_name: list.name + String(n + 1).padStart(2, '0'),
    address_line2: i ? 'Unit 7' : null, city: i ? 'Exampleville' : null, state: i ? 'MA' : null, phone: null, email: null, external_id: null, modified_by: null,
    last_name: 'Example', address_line1: (n + 1) + ' Fictional Street', zip_code: '01234',
  })))
  return { lists, records, tags: [tag] }
}
export const samples = { A: sample('A'), B: sample('B') }
export const reads: Array<{ account: Account; url: URL; signal?: AbortSignal | null }> = []
export const writes: Array<{ account: Account; url: URL; body: object }> = []
export const redirects: string[] = []
export const unexpected: string[] = []

type Delay = { wait: Promise<void>; finish: () => void }
const delays = new Map<string, Delay>()
export function pause(next: 'login' | 'token' | 'mailing_list_records' | 'mailing_lists' | 'mailing_list_tags' | 'tags' | 'edit' | 'mailing_list_versions') {
  let finish!: () => void
  const wait = new Promise<void>(resolve => { finish = resolve })
  delays.set(next, { wait, finish })
  return finish
}
function delay(key: string) {
  const item = delays.get(key)
  delays.delete(key)
  return item?.wait
}

function session(): Session | null {
  return active && { user: { id: id(active, 0) }, access_token: 'fictional-' + active }
}

export function login(account: Account | null, notify = true) {
  active = account
  if (notify) for (const observer of observers) observer(active ? 'SIGNED_IN' : 'SIGNED_OUT', session())
}

export function respond(next: Reply) { reply = next }
export function refresh(table = 'mailing_lists') { listeners.get(table)?.() }

const router = { replace: (value: string) => redirects.push(value) }
export function useRouter() { return router }

export function createClient() {
  const channel = {
    on(_event: string, options: { table: string }, listener: () => void) {
      listeners.set(options.table, listener)
      return this
    },
    subscribe() { return this },
  }
  return {
    auth: {
      async getUser() {
        const user = session()?.user ?? null
        await delay('login')
        return { data: { user } }
      },
      async getSession() {
        await delay('token')
        return { data: { session: session() } }
      },
      onAuthStateChange(listener: Observer) {
        observers.add(listener)
        return { data: { subscription: { unsubscribe() { observers.delete(listener) } } } }
      },
    },
    channel: () => channel, removeChannel: async () => {},
  }
}

function reject(reason: string): never {
  unexpected.push(reason)
  if (typeof window !== 'undefined') window.dispatchEvent(new window.Event('yls-fixture-list-activity'))
  throw Error('Unexpected request in the fictional service')
}

export const service: typeof fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input.toString())
  const auth = new Headers(init?.headers).get('authorization')
  const account = auth === 'Bearer fictional-A' ? 'A' : auth === 'Bearer fictional-B' ? 'B' : null
  if (!account || url.origin !== 'https://lists.invalid' || init?.cache !== 'no-store' ||
      init.redirect !== 'error' || !init.signal) return reject('Scope')
  const table = url.pathname.replace('/rest/v1/', '')
  const source = samples[account]
  const p = url.searchParams
  if (init.method !== 'GET') {
    if (init.method !== 'PATCH' || !['mailing_lists', 'mailing_list_records'].includes(table)) return reject('Method')
    const body = JSON.parse(String(init.body))
    writes.push({ account, url, body })
    if (typeof window !== 'undefined') window.dispatchEvent(new window.Event('yls-fixture-list-activity'))
    if (table === 'mailing_lists') {
      const target = source.lists.find(row => 'eq.' + row.id === p.get('id'))
      if (!target || !target.is_active || p.get('is_active') !== 'eq.true' ||
        p.get('updated_at') !== 'eq.' + target.updated_at) return Response.json({}, { status: 406 })
      if (Object.keys(body).sort().join() !== 'name,updated_at') return reject('List patch')
      Object.assign(target, body)
      return Response.json(target)
    }
    const row = source.records.find(item => 'eq.' + item.id === p.get('id'))
    await delay('edit')
    if (row && 'eq.' + row.mailing_list_id === p.get('mailing_list_id') &&
        'eq.' + row.updated_at === p.get('updated_at') && 'eq.' + row.status === p.get('status') &&
        body.modified_by === id(account, 0)) {
      if (reply === 'lost-before-save') throw Error('Request interrupted')
      Object.assign(row, body)
      if (reply === 'lost-save') throw Error('Confirmation interrupted')
      const parent = source.lists.find(item => item.id === row.mailing_list_id)
      if (!parent || !p.get('select')?.includes('mailing_lists!inner(id,updated_at,is_active)')) {
        return reject('Missing parent receipt')
      }
      return Response.json({ ...row, mailing_lists: reply === 'parent-changed'
        ? { ...parent, is_active: false } : parent })
    }
    return Response.json({ message: 'Fictional stale row' }, { status: 406 })
  }
  reads.push({ account, url, signal: init.signal })
  const mode = reply
  await delay(table)
  if (mode === 'denied') return Response.json({ message: 'Private error' }, { status: 401 })
  if (table === 'mailing_list_versions') {
    const list = source.lists.find(row => 'eq.' + row.id === p.get('mailing_list_id'))
    if (!list || p.get('mailing_lists.created_by') !== 'eq.' + id(account, 0) ||
      p.get('mailing_lists.is_active') !== 'eq.true' || /metadata|snapshot|description|\*/i.test(p.get('select') ?? '') ||
      !new Headers(init.headers).get('prefer')?.includes('count=exact')) return reject('Version scope')
    const visible = mode !== 'hidden-history' && list === source.lists[0]
    const entries = visible ? [2, 1].map(n => ({
      mailing_list_id: list.id, version_number: n, created_at: version,
      record_count: (account === 'A' ? 70 : 80) + n,
      mailing_lists: { id: list.id, created_by: mode === 'foreign-history' ? id('B', 0) : list.created_by, is_active: true },
      snapshot: { notes: 'Fictional private snapshot' }, metadata: { owner: 'Fictional hidden detail' },
    })) : []
    const count = mode === 'partial-history' ? 3 : entries.length
    return Response.json(entries, { headers: { 'content-range': (count ? '0-1/' : '*/') + count } })
  }
  if (table === 'mailing_list_tags') {
    const owner = id(account, 0)
    if (p.get('tag.user_id') !== 'eq.' + owner || p.get('tag.created_by') !== 'eq.' + owner ||
        p.get('tag.team_id') !== 'is.null' || p.get('tag.is_system') !== 'eq.false' ||
        p.get('tag.visibility') !== 'eq.private' || p.get('mailing_lists.is_active') !== 'eq.true' ||
        p.get('order') !== 'mailing_list_id.asc,tag_id.asc') return reject('Tag directory scope')
    const rows = source.lists.filter(list => list.is_active && (mode !== 'missing-list' || list !== source.lists[0]))
      .flatMap(list => list.tags.map(({ tag }) => ({
        mailing_list_id: list.id, tag_id: tag.id, mailing_lists: { id: list.id, is_active: true },
        tag: { id: tag.id, name: tag.name, created_by: owner, team_id: null, visibility: 'private',
          is_system: false, user_id: mode === 'foreign-link' ? id(account === 'A' ? 'B' : 'A', 0) : owner },
      }))).sort((a, b) => a.mailing_list_id.localeCompare(b.mailing_list_id) || a.tag_id.localeCompare(b.tag_id))
    const total = mode === 'partial-links' ? rows.length + 1 : rows.length
    const offset = Number(p.get('offset'))
    const page = rows.slice(offset, offset + Number(p.get('limit')))
    return Response.json(page, { headers: { 'content-range': (page.length ?
      offset + '-' + (offset + page.length - 1) : '*') + '/' + total } })
  }
  if (table === 'mailing_lists') {
    if (p.get('is_active') !== 'eq.true') return reject('Inactive lists')
    if (p.has('id')) {
      const parent = source.lists.find(item => 'eq.' + item.id === p.get('id') && item.is_active &&
        'eq.' + item.updated_at === p.get('updated_at'))
      return parent ? Response.json(parent) : Response.json({}, { status: 406 })
    }
    const rows = mode === 'missing-list' ? source.lists.slice(1) : source.lists.filter(list => list.is_active)
    if (p.get('order') !== 'id.asc' || /tags|metadata|\*/.test(p.get('select') ?? '')) return reject('List directory scope')
    const offset = Number(p.get('offset'))
    const page = [...rows].sort((a, b) => a.id.localeCompare(b.id)).slice(offset, offset + Number(p.get('limit')))
      .map(({ id, created_by, name, record_count, is_active, created_at, updated_at }) =>
        ({ id, created_by, name, record_count, is_active, created_at, updated_at }))
    return Response.json(page, { headers: { 'content-range': (page.length ?
      offset + '-' + (offset + page.length - 1) : '*') + '/' + rows.length } })
  }
  if (table !== 'mailing_list_records' || p.get('mailing_lists.is_active') !== 'eq.true') return reject('Table')
  const target = p.get('mailing_list_id')
  const filtered = source.records.filter(row => !target || 'eq.' + row.mailing_list_id === target)
  const offset = Number(p.get('offset')), limit = Number(p.get('limit'))
  const rows = filtered.slice(offset, offset + limit)
  if (mode === 'other-list') rows[0] = source.records[source.records.length - 1]
  if (mode === 'duplicate') rows[1] = rows[0]
  const count = mode === 'wrong-count' ? 0 : filtered.length
  return Response.json(rows, { headers: mode === 'missing-count' ? {} : {
    'content-range': offset + '-' + (offset + rows.length - 1) + '/' + count,
  } })
}
