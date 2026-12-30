import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { describe, it } from 'mocha'

describe('Editor copy and history', () => {
  it('isolates interrupted replies and new copies through undo and redo', function () {
    this.timeout(90000)
    const output = execFileSync(process.execPath, ['-r', './tests/setup/register.js', 'tests/designer/design-recovery.fixture.ts'], {
      encoding: 'utf8', timeout: 80000, windowsHide: true, stdio: 'pipe',
    })
    assert.match(output, /Verified copy identity and recovery/)
  })
})
