import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { describe, it } from 'mocha'

describe('Current order sender in the wizard', () => {
  it('rechecks the active card, requires explicit correction and ignores late and foreign replies', function () {
    this.timeout(60000)
    const result = execFileSync(process.execPath, ['-r', './tests/setup/register.js', 'tests/orders/verify-sender.fixture.ts'], {
      windowsHide: true, encoding: 'utf8', stdio: 'pipe', timeout: 55000,
    })
    assert.match(result, /Verified sender selection and account changes/)
  })
})
