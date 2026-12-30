import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { describe, it } from 'mocha'

describe('Checkout owner continuity', () => {
  it('binds authorization, submission and a lost receipt to the verified private draft session', function () {
    this.timeout(90000)
    const output = execFileSync(process.execPath,
      ['-r', './tests/setup/register.js', require.resolve('./checkout-owner.fixture')], {
        encoding: 'utf8', windowsHide: true, timeout: 80000, stdio: 'pipe',
      })
    assert.match(output, /Owner checkout checks passed/)
  })
})
