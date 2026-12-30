import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { describe, it } from 'mocha'

describe('Personal file transfer screen', () => {
  it('uses explicit actions and removes file access when the library or account changes', function () {
    this.timeout(90000)
    const result = execFileSync(process.execPath, [
      '-r', './tests/setup/register.js', 'tests/media/transfer-screen.fixture.ts',
    ], { timeout: 80000, stdio: 'pipe', encoding: 'utf8', windowsHide: true })
    assert.match(result, /Checked the fictional transfer screen/)
  })
})
