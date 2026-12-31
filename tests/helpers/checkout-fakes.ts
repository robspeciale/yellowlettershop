import { strict as assert } from 'node:assert'

export interface QueryOperation {
  method: string
  args: readonly unknown[]
}

export interface QueryResult {
  data: unknown
  error: { message: string; code?: string } | null
  count?: number | null
}

export interface QueryPlan {
  table: string
  operations: readonly QueryOperation[]
  result: QueryResult
}

export interface RecordedQuery {
  table: string
  operations: QueryOperation[]
  executed: boolean
}

type Fail = (message: string) => never

class RecordingQuery implements PromiseLike<QueryResult> {
  constructor(
    private readonly plan: QueryPlan,
    private readonly call: RecordedQuery,
    private readonly fail: Fail,
  ) {}

  private record(method: string, args: readonly unknown[]): this {
    if (this.call.executed) this.fail(`Query already executed: ${this.plan.table}`)
    const operation = { method, args: structuredClone(args) }
    const expected = this.plan.operations[this.call.operations.length]
    try {
      assert.deepEqual(operation, expected)
    } catch {
      this.fail(`Unconfigured ${method} operation on ${this.plan.table}`)
    }
    this.call.operations.push(operation)
    return this
  }

  private execute(): Promise<QueryResult> {
    if (this.call.executed) this.fail(`Query already executed: ${this.plan.table}`)
    if (this.call.operations.length !== this.plan.operations.length) {
      this.fail(`Incomplete query on ${this.plan.table}`)
    }
    this.call.executed = true
    return Promise.resolve(structuredClone(this.plan.result))
  }

  select(...args: unknown[]): this { return this.record('select', args) }
  insert(...args: unknown[]): this { return this.record('insert', args) }
  update(...args: unknown[]): this { return this.record('update', args) }
  upsert(...args: unknown[]): this { return this.record('upsert', args) }
  delete(...args: unknown[]): this { return this.record('delete', args) }
  eq(...args: unknown[]): this { return this.record('eq', args) }
  neq(...args: unknown[]): this { return this.record('neq', args) }
  in(...args: unknown[]): this { return this.record('in', args) }
  is(...args: unknown[]): this { return this.record('is', args) }
  gt(...args: unknown[]): this { return this.record('gt', args) }
  gte(...args: unknown[]): this { return this.record('gte', args) }
  lt(...args: unknown[]): this { return this.record('lt', args) }
  lte(...args: unknown[]): this { return this.record('lte', args) }
  order(...args: unknown[]): this { return this.record('order', args) }
  range(...args: unknown[]): this { return this.record('range', args) }
  limit(...args: unknown[]): this { return this.record('limit', args) }

  single(...args: unknown[]): Promise<QueryResult> {
    this.record('single', args)
    return this.execute()
  }

  maybeSingle(...args: unknown[]): Promise<QueryResult> {
    this.record('maybeSingle', args)
    return this.execute()
  }

  then<T = QueryResult, U = never>(
    fulfilled?: ((value: QueryResult) => T | PromiseLike<T>) | null,
    rejected?: ((reason: unknown) => U | PromiseLike<U>) | null,
  ): Promise<T | U> {
    return this.execute().then(fulfilled, rejected)
  }
}

/** Plans specify every query operation, including ownership filters and writes. */
export function createRecordingSupabase(plans: readonly QueryPlan[]) {
  const expected = structuredClone(plans)
  const calls: RecordedQuery[] = []
  const violations: string[] = []
  const fail: Fail = (message) => {
    violations.push(message)
    throw new Error(message)
  }

  const client = {
    from(table: string): RecordingQuery {
      const plan = expected[calls.length]
      if (!plan || plan.table !== table) fail(`Unconfigured query on ${table}`)
      const call: RecordedQuery = { table, operations: [], executed: false }
      calls.push(call)
      return new RecordingQuery(plan, call, fail)
    },
  }

  return {
    client,
    calls,
    assertComplete(): void {
      assert.deepEqual(violations, [], 'Unexpected database calls occurred')
      assert.equal(calls.length, expected.length, 'Expected database queries were not started')
      assert.ok(calls.every((call) => call.executed), 'Expected database queries were not awaited')
    },
  }
}

export interface TestRequest {
  headers: Headers
  json(): Promise<unknown>
}

export interface TestResponse {
  status: number
  ok: boolean
  json(): Promise<unknown>
}

export type TestRouteHandler = (request: TestRequest, context?: unknown) => Promise<TestResponse>

export const fakeNextServer = {
  NextResponse: {
    json(body: unknown, init: { status?: number } = {}): TestResponse {
      const status = init.status ?? 200
      const value = structuredClone(body)
      return { status, ok: status >= 200 && status < 300, json: async () => structuredClone(value) }
    },
  },
}

export function jsonRequest(body: unknown, headers: Record<string, string> = {}): TestRequest {
  const value = structuredClone(body)
  return { headers: new Headers(headers), json: async () => structuredClone(value) }
}

type AuthHandler = (
  request: TestRequest,
  auth: { userId: string; user: { id: string } },
  context?: unknown,
) => Promise<TestResponse>

/** This tests route behavior, not the production authentication middleware. */
export function fakeAuth(userId: string | null = 'test-user') {
  return {
    withAuth(handler: AuthHandler): TestRouteHandler {
      return async (request, context) => userId === null
        ? fakeNextServer.NextResponse.json({ error: 'Authentication required' }, { status: 401 })
        : handler(request, { userId, user: { id: userId } }, context)
    },
  }
}
