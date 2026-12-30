import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { describe, it } from 'mocha'

describe('Designer image picker', () => {
  it('exercises the regular editor with held and fictional transfer services', function () {
    this.timeout(90000)
    const output = execFileSync(process.execPath, [
      '-r', './tests/setup/register.js', 'tests/designer/picker-session.fixture.ts',
    ], { timeout: 80000, stdio: 'pipe', encoding: 'utf8', windowsHide: true })
    assert.match(output, /Verified private image placement/)
  })
})
