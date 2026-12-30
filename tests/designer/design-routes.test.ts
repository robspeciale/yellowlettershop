import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { describe, it } from 'mocha'

describe('Artwork save and preview routes', () => {
  it('checks both sides, owner, copy identity and revision before linking artwork', function () {
    this.timeout(90000)
    const output = execFileSync(process.execPath, ['-r', './tests/setup/register.js', 'tests/designer/design-routes.fixture.ts'], {
      encoding: 'utf8', timeout: 80000, windowsHide: true, stdio: 'pipe',
    })
    assert.match(output, /Verified saved designs, revisions and PDF dimensions/)
  })
})
