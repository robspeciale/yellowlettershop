import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { describe, it } from 'mocha'

describe('Opening an issued proof containing private artwork', () => {
  for (const kind of ['designer', 'checkout']) {
    it(kind + ' withholds interrupted, expired, changed and revoked samples after restart', function () {
      this.timeout(90000)
      const out = execFileSync(process.execPath, [
        '-r', './tests/setup/register.js', 'tests/designer/private-download.fixture.ts', kind,
      ], { encoding: 'utf8', timeout: 80000, windowsHide: true, stdio: 'pipe' })
      assert.match(out, /Passed private publication and fresh access checks/)
    })
  }
})
