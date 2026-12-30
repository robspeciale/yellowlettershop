import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { describe, it } from 'mocha'
import { transferSlot, type TransferAction, type TransferLimits } from '@/lib/rate-limit/private-transfer'
import { alice, bob } from '../../tags/examples'
import { counters } from './mock-counter'

const next = (limits: TransferLimits | undefined, owner: string = alice, action: TransferAction = 'upload') =>
  transferSlot(limits, owner, action, new AbortController().signal)

describe('Private file requests using shared counts', () => {
  it('counts the current owner and operation across independent requests', async () => {
    const { limits, entries } = counters(2)
    const signals: AbortSignal[] = []
    const a = { ...limits, increment: async (key: string, seconds: number, signal: AbortSignal) => {
      signals.push(signal)
      return limits.increment(key, seconds, signal)
    } }
    const b = { ...limits }
    const results = await Promise.all([next(a), next(b), next(a), next(b)])
    assert.equal(results.filter(value => value === 'allowed').length, 2)
    assert.equal(results.filter(value => value === 'exhausted').length, 2)
    assert.equal(await next(b, alice.toUpperCase()), 'exhausted')
    assert.equal(await next(a, bob), 'allowed')
    for (const action of ['read', 'permit', 'verify'] as const) assert.equal(await next(b, alice, action), 'allowed')
    assert.equal(entries.size, 5)
    assert.ok(signals.length > 0 && signals.every(signal => !signal.aborted))
    assert.equal(entries.get('yls:original:upload:' + alice), 5)
  })

  it('withholds access for malformed counts, absent policy and lost receipts', async () => {
    const { limits, entries } = counters(1)
    for (const value of [-1, NaN, Infinity, null, undefined, 0.25, 2 ** 31, '1', { data: 1 }, 0]) {
      assert.equal(await next({ ...limits, increment: async () => value }), 'unavailable')
    }
    for (const value of [undefined, { ...limits, seconds: 0 }, { ...limits, seconds: 86401 },
      { ...limits, maximum: { ...limits.maximum, upload: 0.5 } }, { ...limits, timeoutMs: 30001 }]) {
      assert.equal(await next(value), 'unavailable')
    }
    assert.equal(await next(limits, 'missing'), 'unavailable')
    assert.equal(await next(limits, alice, 'unsupported' as TransferAction), 'unavailable')
    assert.equal(entries.size, 0)
    assert.equal(await next({ ...limits, increment: async (...args) => {
      await limits.increment(...args)
      throw Error('Fictional lost reply')
    } }), 'unavailable')
    assert.equal(entries.size, 1)
    assert.equal(await next({ ...limits }), 'exhausted')
    assert.equal(await next({ ...limits }, bob), 'allowed')
  })

  it('stops when the caller leaves or the counter does not honor cancellation', async () => {
    for (const abort of [false, true]) {
      const controller = new AbortController()
      const { limits, entries } = counters()
      let settle: ((value: number) => void) | undefined
      let observed = false
      const pending = transferSlot({ ...limits, timeoutMs: abort ? 3000 : 10,
        increment: async (_key, _duration, signal) => {
          signal.addEventListener('abort', () => { observed = true })
          return new Promise<number>(resolve => { settle = resolve })
        },
      }, alice, 'upload', controller.signal)
      if (abort) controller.abort()
      assert.equal(await pending, 'unavailable')
      assert.equal(observed, true)
      assert.ok(settle)
      settle(1)
      assert.equal(await pending, 'unavailable')
      controller.abort()
      assert.equal(await transferSlot(limits, alice, 'upload', controller.signal), 'unavailable')
      assert.equal(entries.size, 0)
    }
  })

  it('stops before reading the body or saving anything and keeps internal errors private', function () {
    this.timeout(60000)
    const out = execFileSync(process.execPath, [
      '-r', './tests/setup/register.js', 'tests/lib/rate-limit/transfer.fixture.ts',
    ], { stdio: 'pipe', encoding: 'utf8', windowsHide: true, timeout: 50000 })
    assert.match(out, /Verified request holds, account checks and one receipt/)
  })
})
