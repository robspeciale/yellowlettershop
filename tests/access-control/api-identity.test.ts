import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { describe, it } from 'mocha'

describe('API credential selection', function () {
  this.timeout(60000)
  it('uses cookies only when the Authorization header is absent, including on staff routes', () => {
    const output = execFileSync(process.execPath, [
      '-r', './tests/setup/register.js', 'tests/access-control/api-identity.fixture.ts',
    ], { encoding: 'utf8', timeout: 55000, windowsHide: true, stdio: 'pipe' })
    assert.match(output, /Verified API credential selection/)
  })
})
