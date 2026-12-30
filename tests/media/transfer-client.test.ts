import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { describe, it } from 'mocha'

describe('Personal file transfer client', () => {
  it('recovers only the same original and checks the owner, receipt, exact bytes and deadline', function () {
    this.timeout(90000)
    const result = execFileSync(process.execPath, [
      '-r', './tests/setup/register.js', 'tests/media/transfer-client.fixture.ts',
    ], { timeout: 80000, stdio: 'pipe', encoding: 'utf8', windowsHide: true })
    assert.match(result, /Checked the fictional transfer client/)
  })
})
