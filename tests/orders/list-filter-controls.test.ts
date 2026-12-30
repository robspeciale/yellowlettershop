import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { describe, it } from 'mocha'

describe('List filters in the signed-in manager', () => {
  it('shares selection, handles missing links, holds stale filters and clears account state', function () {
    this.timeout(120_000)
    const output = execFileSync(process.execPath, [
      '-r', './tests/setup/register.js', 'tests/orders/list-filters.fixture.ts',
    ], { timeout: 110_000, windowsHide: true, stdio: 'pipe', encoding: 'utf8' })
    for (const check of ['paging', 'grouped rules', 'missing and conflicting', 'sign-out']) {
      assert.ok(output.includes('Passed ' + check), 'Missing check for ' + check)
    }
    assert.match(output, /Refresh checks verified/)
    assert.match(output, /zero writes/)
  })
})
