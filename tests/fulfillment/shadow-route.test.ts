import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { describe, it } from 'mocha'

describe('local shadow proof dashboard API', function () {
  this.timeout(60000)
  it('checks local access, staff roles, request integrity and safe failures without external calls', () => {
    const result = execFileSync(process.execPath, [
      '-r', './tests/setup/register.js', 'tests/fulfillment/shadow-route.fixture.ts',
    ], { timeout:55000, windowsHide:true, stdio:'pipe', encoding:'utf8' })
    assert.match(result, /Verified shadow dashboard route/)
  })
})
