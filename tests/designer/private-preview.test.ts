import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { describe, it } from 'mocha'

describe('Protected originals at publication', () => {
  for (const route of ['designer', 'checkout']) {
    it(route + ' checks the file on each proof and withholds unverified results', function () {
      this.timeout(90000)
      const output = execFileSync(process.execPath, [
        '-r', './tests/setup/register.js', 'tests/designer/private-preview.fixture.ts', route,
      ], { encoding: 'utf8', timeout: 80000, windowsHide: true, stdio: 'pipe' })
      assert.ok(output.includes('Verified protected image ' + route))
    })
  }
})
