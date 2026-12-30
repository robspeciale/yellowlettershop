import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { describe, it } from 'mocha'

describe('Order wizard sender cards', () => {
  for (const [mode, title] of [
    ['route', 'keeps sender reads and interrupted creation bound to the draft account'],
    ['form', 'recovers lost replies in the creation form and ignores stale confirmations'],
  ]) {
    it(title, function () {
      this.timeout(60000)
      const output = execFileSync(process.execPath,
        ['-r', './tests/setup/register.js', require.resolve('./wizard-cards.fixture'), mode], {
          timeout: 50000, windowsHide: true, stdio: 'pipe', encoding: 'utf8',
        })
      assert.ok(output.includes('Sender card checks passed ' + mode))
    })
  }
})
