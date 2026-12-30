// In-memory PostgREST responses. Never contact the configured project.
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

export function directory(owner: string, other: string) {
  const list = {
    id: randomUUID(), created_by: owner, name: 'Sample list', source_type: 'manual', is_active: true,
    purchase_count: 0, updated_at: new Date(Date.now() - 5_000).toISOString(),
  }
  const foreign = { ...list, id: randomUUID(), created_by: other, name: 'Other list' }
  const row = {
    id: randomUUID(), status: 'active', updated_at: list.updated_at, mailing_list_id: list.id, first_name: 'Jordan', last_name: 'Example',
    address_line1: '10 Fictional Road', address_line2: 'Unit 2', city: 'New Town', state: 'MA', zip_code: '01234',
    email: 'jordan@example.invalid', phone: '555-0100', data_source: 'manual',
    additional_data: { Company: 'Paper Works', unused: 'private field' }, metadata: {},
  }
  const prefix = Array.from({ length: 500 }, (_, index) => ({
    ...row, id: randomUUID(), first_name: 'Test', address_line1: String(index + 1) + ' Sample Lane',
  }))
  const state = {
    suppressed: false, archived: false, changedJoin: false, repeat: false, partial: false, fail: false,
    afterLookup: undefined as (() => void) | undefined,
  }
  const offsets: number[] = []
  const violations: string[] = []
  const reads: string[] = []
  const transport: typeof fetch = async (input, options) => {
    const url = new URL(String(input)), q = url.searchParams
    const table = url.pathname.split('/').at(-1)
    function forbid() {
      violations.push('Unexpected transfer or missing scope')
      return Response.json({ message: 'unexpected' }, { status: 400 })
    }
    if (url.origin !== 'http://127.0.0.1:1' || options?.method !== 'GET' || !q.has('select') ||
        q.get('select')?.includes('*') || /Jordan|Example|Fictional|01234|private|555-0100/i.test(url.search)) return forbid()
    reads.push(String(table))
    if (state.fail) return Response.json({ message: 'internal database detail' }, { status: 400 })
    const offset = Number(q.get('offset'))
    const limit = Number(q.get('limit') ?? 500)
    function page(data: unknown[]) {
      return Response.json(data.slice(offset, offset + limit), { headers: { 'Content-Range': '*/' + data.length } })
    }
    const account = q.get(table === 'mailing_lists' ? 'created_by' : 'mailing_lists.created_by')
    if (account !== 'eq.' + owner && account !== 'eq.' + other) return forbid()
    if (table === 'mailing_lists') {
      if (q.get('is_active') !== 'eq.true' || q.get('metadata->orderUploadStage') !== 'is.null' ||
          q.get('source_type') !== 'in.(upload,manual,imported)' || q.get('purchase_count') !== 'eq.0') return forbid()
      return page([list, foreign].filter(l => 'eq.' + l.created_by === account && !state.archived && l.is_active &&
        ['manual', 'upload', 'imported'].includes(l.source_type) && !l.purchase_count &&
        (!q.has('id') || q.get('id') === 'eq.' + l.id)))
    }
    if (table !== 'mailing_list_records' || !q.get('select')?.includes('mailing_lists!inner')) return forbid()
    if (q.get('or') === '(status.neq.active,status.is.null)') {
      return page(state.suppressed && account === 'eq.' + owner ? [{
        ...row, status: 'doNotContact', id: randomUUID(), mailing_list_id: randomUUID(), mailing_lists: { created_by: owner },
      }] : [])
    }
    if (account !== 'eq.' + owner || q.get('mailing_list_id') !== 'eq.' + list.id ||
        q.get('mailing_lists.is_active') !== 'eq.true' || q.get('mailing_lists.metadata->orderUploadStage') !== 'is.null' ||
        q.get('status') !== 'eq.active' || !q.has('limit') || limit !== 500 ||
        q.get('order') !== 'created_at.desc,id.desc') return forbid()
    if (!q.get('select')?.startsWith('id,mailing_list_id,status,updated_at,')) return forbid()
    const id = q.get('id')
    const selected = id?.startsWith('in.(') ? id.slice(4, -1).split(',') : null
    if (selected && selected.length > 25) return forbid()
    offsets.push(offset)
    const data = [...prefix, state.repeat ? prefix[0] : row].filter(r => r.status === 'active' &&
      (selected ? selected.includes(r.id) : !id || id === 'eq.' + r.id))
    if (offset && state.partial) data.pop()
    const reply = page(data.map(r => ({ ...r, mailing_lists: state.changedJoin ? foreign : list })))
    if (data.slice(offset, offset + limit).includes(row)) state.afterLookup?.()
    return reply
  }
  const db = createClient('http://127.0.0.1:1', 'fictional', {
    global: { fetch: transport }, auth: { persistSession: false, autoRefreshToken: false },
  })
  return { list, foreign, row, state, violations, offsets, reads, from: db.from.bind(db) }
}
