import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { describe, it } from 'mocha'

describe('printer receipts and shipment recovery', function () {
  this.timeout(60000)
  it('holds unverified updates and recovers staff transitions without a second notice or submission', () => {
    const result = execFileSync(process.execPath, [
      '-r', './tests/setup/register.js', 'tests/fulfillment/dispatch-recovery.fixture.ts',
    ], { timeout:55000, windowsHide:true, stdio:'pipe', encoding:'utf8' })
    assert.match(result, /Verified dispatch recovery/)
  })
  it('keeps one reservation, verifies the staged package and never retries an uncertain vendor request', () => {
    const result = execFileSync(process.execPath, [
      '-r', './tests/setup/register.js', 'tests/fulfillment/dispatch-handoff.fixture.ts',
    ], { timeout:55000, windowsHide:true, stdio:'pipe', encoding:'utf8' })
    assert.match(result, /Verified handoff gates/)
  })
})
