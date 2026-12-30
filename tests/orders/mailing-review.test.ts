import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { describe, it } from 'mocha'

describe('Read-only owner and staff mailing recovery', () => {
  it('keeps original evidence visible only to the right viewer and blocks unsafe actions', function (this: import('mocha').Context) {
    this.timeout(60000)
    const output = execFileSync(process.execPath,[
      '-r','./tests/setup/register.js','tests/orders/mailing-review.fixture.ts',
    ],{ encoding:'utf8', timeout:55000, stdio:'pipe', windowsHide:true })
    assert.match(output,/Verified read-only mailing review, owner isolation, staff revocation and zero provider requests/)
  })
})
