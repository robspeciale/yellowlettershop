import type { SupabaseClient } from '@supabase/supabase-js'

export const LIST_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
export const OWNER_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
export const OTHER_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
export const TEAM_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
export const JOB_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
export const MAPPING = {
  firstName: 'first_name', lastName: 'last_name', address: 'address_line_1',
  address2: 'address_line_2', city: 'city', state: 'state', zipCode: 'zip_code',
  email: 'email', phone: 'phone', company: 'company',
}

export function savedRow(index: number): Record<string, unknown> {
  return {
    id: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
    first_name: 'Example', last_name: 'Recipient', address_line1: `${index} Main St`,
    address_line2: '', city: 'Austin', state: 'TX', zip_code: '78701',
    email: '', phone: '', additional_data: { company: 'Example Company' },
  }
}

export function inlineRow(): Record<string, unknown> {
  return {
    first_name: 'Example', last_name: 'Recipient', address_line_1: '1 Main St',
    city: 'Austin', state: 'TX', zip_code: '78701', company: 'Example Company',
  }
}

interface Query {
  table: string
  mode: 'read' | 'count' | 'insert' | 'update'
  columns?: string
  filters: Record<string, unknown>
  after?: string
  orderBy?: string
  ascending?: boolean
  limit?: number
  value?: Record<string, unknown>
}

interface Result {
  data: unknown
  error: { message: string } | null
  count: number | null
}

class FakeQuery {
  private query: Query
  constructor(private db: FakeCheckoutDb, table: string) {
    this.query = { table, mode: 'read', filters: {} }
  }
  select(columns = '*', options?: { head?: boolean }) {
    this.query.columns = columns
    if (options?.head) this.query.mode = 'count'
    return this
  }
  eq(column: string, value: unknown) { this.query.filters[column] = value; return this }
  gt(column: string, value: string) {
    if (column !== 'id') throw new Error('Unexpected pagination column')
    this.query.after = value
    return this
  }
  order(column: string, options: { ascending: boolean }) {
    this.query.orderBy = column
    this.query.ascending = options.ascending
    return this
  }
  limit(value: number) { this.query.limit = value; return this }
  insert(value: Record<string, unknown>) { this.query.mode = 'insert'; this.query.value = value; return this }
  update(value: Record<string, unknown>) { this.query.mode = 'update'; this.query.value = value; return this }
  maybeSingle() { return this }
  single() { return this }
  then<TResult1 = Result, TResult2 = never>(
    fulfilled?: ((value: Result) => TResult1 | PromiseLike<TResult1>) | null,
    rejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve().then(() => this.db.execute(this.query)).then(fulfilled, rejected)
  }
}

export class FakeCheckoutDb {
  list: Record<string, unknown> | null = { id: LIST_ID, created_by: OWNER_ID, team_id: null }
  profile: Record<string, unknown> | null = { team_id: null }
  calls: Query[] = []
  countResponses: (number | null)[] = []
  pageResponses: unknown[] = []
  rowCap = 1000
  fail: { table: string; mode?: Query['mode']; status?: string } | null = null
  inserted: Record<string, unknown> | null = null
  updates: Record<string, unknown>[] = []
  private finish: () => void = () => undefined
  finished = new Promise<void>(resolve => { this.finish = resolve })

  constructor(public records: Record<string, unknown>[] = [savedRow(1)]) {}

  client(): SupabaseClient {
    return { from: (table: string) => new FakeQuery(this, table) } as unknown as SupabaseClient
  }

  execute(query: Query): Result {
    this.calls.push(query)
    const result: Result = { data: null, error: null, count: null }
    if (this.fail?.table === query.table && (!this.fail.mode || this.fail.mode === query.mode)
      && (!this.fail.status || this.fail.status === query.value?.status)) {
      return { ...result, error: { message: 'PRIVATE_DATABASE_DETAIL' } }
    }
    if (query.table === 'mailing_lists') return { ...result, data: this.list }
    if (query.table === 'user_profiles') return { ...result, data: this.profile }
    if (query.table === 'mailing_list_records') {
      if (query.mode === 'count') {
        const count = this.countResponses.length ? this.countResponses.shift()! : this.records.length
        return { ...result, count }
      }
      if (this.pageResponses.length) return { ...result, data: this.pageResponses.shift() }
      const rows = [...this.records].sort((a, b) => String(a.id).localeCompare(String(b.id)))
        .filter(row => !query.after || String(row.id) > query.after)
        .slice(0, Math.min(query.limit ?? 1000, this.rowCap))
      return { ...result, data: rows }
    }
    if (query.table === 'accuzip_validation_jobs' && query.value) {
      if (query.mode === 'insert') {
        this.inserted = query.value
        return { ...result, data: { id: JOB_ID } }
      }
      if (query.mode === 'update') {
        this.updates.push(query.value)
        if (['completed', 'error'].includes(String(query.value.status))) this.finish()
        return result
      }
    }
    throw new Error('Unexpected fake database operation')
  }
}
