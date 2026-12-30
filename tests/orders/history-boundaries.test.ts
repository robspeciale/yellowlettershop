import { strict as assert } from 'node:assert'
import { spawnSync } from 'node:child_process'
import { describe, it } from 'mocha'

describe('Legacy history safeguards', () => {
  it('holds every unsupported execution and generic event without data access', function () {
    this.timeout(45000)
    const result = spawnSync(process.execPath,
      ['-r', './tests/setup/register.js', require.resolve('./history-boundaries.fixture')], {
        env: { NODE_ENV: 'test' }, encoding: 'utf8', windowsHide: true, timeout: 40000,
      })
    if (result.error) throw result.error
    assert.equal(result.status, 0, result.stderr)
    assert.match(result.stdout, /Verified legacy history safeguards/)
  })
})
