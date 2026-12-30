import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { describe, it } from 'mocha'
import { readRecordPage } from '@/lib/mailing-lists/manager-rows'

describe('Private mailing list manager', () => {
  it('never widens a malformed selection or a cancelled page into a read of every list', async () => {
    let queries = 0
    const db = { from() { queries++; throw Error('Unexpected query') } } as unknown as Parameters<typeof readRecordPage>[0]
    const all = { kind: 'all' } as const
    const options = { offset: 0, limit: 20, sort: { column: 'name', direction: 'asc' as const }, signal: new AbortController().signal }
    await assert.rejects(readRecordPage(db, { kind: 'lists' } as never, options))
    await assert.rejects(readRecordPage(db, { kind: 'selected', id: '' }, options))
    for (const invalid of [
      { offset: -1 }, { offset: 0.5 }, { limit: 0 }, { limit: Number.MAX_SAFE_INTEGER, offset: 1 },
      { sort: { column: 'notes', direction: 'asc' as const } },
      { sort: { column: 'name', direction: 'invalid' as never } },
      { signal: AbortSignal.abort() },
    ]) await assert.rejects(readRecordPage(db, all, { ...options, ...invalid }))
    assert.equal(queries, 0)
  })

  it('isolates sessions, selections, late responses, history and pending changes', function () {
    this.timeout(120_000)
    const output = execFileSync(process.execPath, [
      '-r', './tests/setup/register.js', 'tests/orders/private-lists.fixture.ts',
    ], { timeout: 110_000, windowsHide: true, stdio: 'pipe', encoding: 'utf8' })
    for (const check of ['selection', 'replies', 'identity', 'history', 'edits', 'versions', 'exclusions']) {
      assert.ok(output.includes('Passed ' + check), 'Missing check for ' + check)
    }
    assert.match(output, /Zero unexpected requests/)
  })
})
