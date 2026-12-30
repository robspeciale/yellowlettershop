import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { getListVersionHistory, type VersionScope } from '@/lib/mailing-lists/verified-list-history'

const list = randomUUID()
const owner = randomUUID()
const example = (number: number) => ({
  version_number: number, created_at: '2026-03-15T00:00:00Z', record_count: number + 10,
  mailing_list_id: list, mailing_lists: { id: list, is_active: true, created_by: owner },
  change_description: 'Private description', snapshot: ['Private recipient'], metadata: { plan: 'Private notes' },
})
function fakeScope(data: object[], count: number | null = data.length, failed = false) {
  const controller = new AbortController()
  const calls: Record<string, string> = {}
  let reads = 0
  const query = {
    from(table: string) { calls.table = table; reads++; return this },
    select(fields: string, options: { count: string }) { calls.fields = fields; calls.count = options.count; return this },
    eq(key: string, value: string) { calls[key] = value; return this },
    order(column: string, options: { ascending: boolean }) {
      calls.order = column + (options.ascending ? '.asc' : '.desc')
      return this
    },
    abortSignal(signal: AbortSignal) {
      assert.equal(signal, controller.signal)
      return Promise.resolve({ data, count, error: failed ? Error('Fictional database details') : null })
    },
  }
  return {
    reads: () => reads, calls, controller,
    scope: { owner, db: query as unknown as VersionScope['db'], signal: controller.signal },
  }
}

describe('Saved mailing list protections', () => {
  it('shows verified owner version labels without addresses, descriptions, snapshots or recovery promises', async () => {
    const { scope, calls } = fakeScope([example(2), example(1)])
    const summary = await getListVersionHistory(list, scope)
    assert.deepEqual(summary, [2, 1].map(version_number => ({
      version_number, record_count: version_number + 10, created_at: '2026-03-15T00:00:00Z',
    })))
    assert.doesNotMatch(calls.fields, /snapshot|metadata|name|description|criteria|\*/)
    assert.equal(calls.table, 'mailing_list_versions')
    assert.equal(calls.count, 'exact')
    assert.equal(calls.order, 'version_number.desc')
    assert.equal(calls.mailing_list_id, list)
    assert.equal(calls['mailing_lists.created_by'], owner)
    assert.equal(calls['mailing_lists.is_active'], true)
  })

  it('never presents a missing or incomplete response as the current list or a usable backup', async () => {
    const one = example(1)
    const parent = one.mailing_lists
    for (const check of [
      fakeScope([]), fakeScope([one], null), fakeScope([one], 2), fakeScope([one], 1, true),
      fakeScope([one, one]), fakeScope([example(3), one]), fakeScope([one, example(2)]),
      fakeScope([{ ...one, mailing_list_id: randomUUID() }]),
      fakeScope([{ ...one, mailing_lists: { ...parent, id: randomUUID() } }]),
      fakeScope([{ ...one, mailing_lists: { ...parent, created_by: randomUUID() } }]),
      fakeScope([{ ...one, mailing_lists: { ...parent, is_active: false } }]),
      fakeScope([{ ...one, created_at: 'unknown' }]), fakeScope([{ ...one, record_count: -1 }]),
      fakeScope([{ ...one, record_count: null }]), fakeScope([{ ...one, version_number: 0 }]),
    ]) {
      await assert.rejects(getListVersionHistory(list, check.scope), { message: 'LIST_HISTORY_UNAVAILABLE' })
    }
  })

  it('stops cancelled and invalid history requests before reading private data', async () => {
    const fixture = fakeScope([example(1)])
    await assert.rejects(getListVersionHistory(list))
    await assert.rejects(getListVersionHistory('', fixture.scope))
    await assert.rejects(getListVersionHistory(list, { ...fixture.scope, owner: '' }))
    fixture.controller.abort()
    await assert.rejects(getListVersionHistory(list, fixture.scope))
    assert.equal(fixture.reads(), 0)
  })

  it('holds direct requests and older list helpers without starting a job or inspecting records', function () {
    this.timeout(90_000)
    const result = execFileSync(process.execPath, [
      '-r', './tests/setup/register.js', 'tests/orders/list-history.fixture.ts',
    ], { timeout: 80_000, windowsHide: true, stdio: 'pipe', encoding: 'utf8' })
    assert.match(result, /Verified signed-out, invalid, cookie and token requests/)
    assert.match(result, /Verified job reports and pending cancellation receipts/)
    assert.match(result, /Verified paused list operations/)
    assert.match(result, /No unexpected queries or network calls/)
  })
})
