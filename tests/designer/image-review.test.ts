import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { describe, it } from 'mocha'

describe('Private PDF preview image review', () => {
  for (const route of ['designer', 'checkout']) {
    it(route + ' rejects incomplete artwork on either side before storing any preview', function () {
      this.timeout(90000)
      const output = execFileSync(process.execPath, [
        '-r', './tests/setup/register.js', 'tests/designer/image-review.fixture.ts', route,
      ], { encoding: 'utf8', timeout: 80000, windowsHide: true, stdio: 'pipe' })
      assert.ok(output.includes('Verified offline image review for ' + route))
    })
  }
})
