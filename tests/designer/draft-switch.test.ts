import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { describe, it } from 'mocha'

describe('Designer draft navigation', () => {
  it('keeps the correct recovery copy during interruptions and account changes', function () {
    this.timeout(90000)
    const output = execFileSync(process.execPath, [
      '-r', './tests/setup/register.js', 'tests/designer/draft-switch.fixture.ts',
    ], { timeout: 80000, stdio: 'pipe', encoding: 'utf8', windowsHide: true })
    assert.match(output, /Verified private design visits/)
  })
})
