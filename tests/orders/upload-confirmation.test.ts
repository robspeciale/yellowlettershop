import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { describe, it } from 'mocha'

describe('Upload confirmation in the mapping step', () => {
  it('advances only after matching the active attempt, name and quantity', function () {
    this.timeout(65000)
    const result = execFileSync(process.execPath, [
      '-r', './tests/setup/register.js', 'tests/orders/upload-confirmation.fixture.ts',
    ], { timeout: 55000, windowsHide: true, stdio: 'pipe', encoding: 'utf8' })
    assert.match(result, /Verified current CSV and spreadsheet confirmations with one linked list/)
  })
})
