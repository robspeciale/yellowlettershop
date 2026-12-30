import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { describe, it } from 'mocha'

describe('Designer recipient route', function () {
  this.timeout(60000)
  it('checks active ownership at read time and pages tied timestamps consistently', () => {
    const output = execFileSync(process.execPath, [
      '-r', './tests/setup/register.js', 'tests/designer/recipient-route.fixture.ts',
    ], { timeout: 55000, encoding: 'utf8', stdio: 'pipe', windowsHide: true })
    assert.match(output, /Verified designer recipient visibility and paging/)
  })
})
