import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { describe, it } from 'mocha'

describe('Card authorization and proof decisions', function () {
  this.timeout(60000)
  it('checks card challenges, deadlines and interrupted requests without live providers', () => {
    const output = execFileSync(process.execPath, [
      '-r', './tests/setup/register.js', 'tests/payments/payment-route.fixture.ts',
    ], { timeout: 55000, encoding: 'utf8', stdio: 'pipe', windowsHide: true })
    assert.match(output, /Verified payment recovery/)
  })
})
