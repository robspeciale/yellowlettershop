import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { describe, it } from 'mocha'

describe('Order list upload route', function () {
  this.timeout(60000)
  it('checks mappings, partial writes and owner-only reload across pages', () => {
    const output = execFileSync(process.execPath, [
      '-r', './tests/setup/register.js', 'tests/orders/upload-list-route.fixture.ts',
    ], { timeout: 55000, encoding: 'utf8', stdio: 'pipe', windowsHide: true })
    assert.match(output, /Verified upload and reload/)
  })
})
