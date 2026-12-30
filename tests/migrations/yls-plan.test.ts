import { execFileSync } from 'node:child_process'
import { strict as assert } from 'node:assert'

describe('YLS migration safety', () => {
  it('checks the pinned plan and hosted inspection with a simulated transport', function () {
    this.timeout(30000)
    const result = execFileSync(process.execPath, ['tests/migrations/yls-runner.mjs'], { encoding: 'utf8' })
    assert.match(result, /PASS migration identity/)
  })
})
