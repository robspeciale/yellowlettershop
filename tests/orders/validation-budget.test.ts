import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { describe, it } from 'mocha'

describe('Fictional validation reservations across workers', () => {
  it('protects the final expense allowance and final batch across restart', function () {
    this.timeout(150000)
    const out = execFileSync(process.execPath, [
      '-r', './tests/setup/register.js', 'tests/orders/validation-budget.fixture.ts',
    ], { stdio: 'pipe', encoding: 'utf8', windowsHide: true, timeout: 140000 })
    assert.match(out, /Verified two budget races, worker restarts and zero charges/)
  })
})
