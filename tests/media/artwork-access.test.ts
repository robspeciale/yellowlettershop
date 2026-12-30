import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { describe, it } from 'mocha'

describe('Private artwork access', () => {
  it('checks owner sessions, closed routes, private sets, expiry, lost responses and private bytes', function () {
    this.timeout(60000)
    const output = execFileSync(process.execPath, ['-r', './tests/setup/register.js', 'tests/media/artwork-requests.fixture.ts'],
      { encoding: 'utf8', windowsHide: true, timeout: 55000 })
    assert.match(output, /Verified private artwork requests locally/)
  })
})
