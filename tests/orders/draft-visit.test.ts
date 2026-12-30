import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { describe, it } from 'mocha'

describe('Order page draft navigation', () => {
  it('switches cleanly and preserves first saves, conflicts and customer boundaries', function () {
    this.timeout(60000)
    const output = execFileSync(process.execPath, [
      '-r', './tests/setup/register.js', 'tests/orders/draft-visit.fixture.tsx',
    ], { encoding: 'utf8', windowsHide: true, timeout: 50000, stdio: 'pipe' })
    assert.match(output, /Verified draft navigation, old replies, queued first saves, unsaved changes and account closure/)
  })
})
