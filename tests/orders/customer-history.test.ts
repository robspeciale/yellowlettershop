import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { describe, it } from 'mocha'

describe('Verified order history across pages and accounts', () => {
  for (const [label, file] of [
    ['reads every page including ties and undated orders without combining owners', 'customer-history.fixture'],
    ['keeps history, counts and search private through interruptions and account changes', 'customer-history-screen.fixture'],
  ]) {
    it(label, function () {
      this.timeout(65000)
      const result = execFileSync(process.execPath, ['-r','./tests/setup/register.js','tests/orders/' + file + '.ts'],
        { encoding:'utf8', windowsHide:true, stdio:'pipe', timeout:58000 })
      assert.match(result, /Verified private order history/)
    })
  }
})
