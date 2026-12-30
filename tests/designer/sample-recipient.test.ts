import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { describe, it } from 'mocha'

describe('Private designer sample', () => {
  it('resolves the current recipient before creating and reopening either kind of PDF', function () {
    this.timeout(65000)
    const output = execFileSync(process.execPath, [
      '-r', './tests/setup/register.js', 'tests/designer/sample-recipient.fixture.ts',
    ], { encoding:'utf8', windowsHide:true, timeout:55000 })
    assert.match(output, /PASS private selection, current recipient, text and image proofs, withdrawal and expiry/)
  })
})
