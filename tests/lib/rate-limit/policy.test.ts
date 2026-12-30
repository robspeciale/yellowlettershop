import { describe, it } from 'mocha'
import { strict as assert } from 'assert'
import { evaluateRateLimit, rateLimitKey } from '../../../lib/rate-limit/policy'

describe('rateLimitKey', () => {
  it('namespaces by scope and identifier', () => {
    assert.equal(rateLimitKey('auth', '1.2.3.4'), 'auth:1.2.3.4')
  })
  it('falls back to "unknown" for an empty identifier', () => {
    assert.equal(rateLimitKey('auth', ''), 'auth:unknown')
    assert.equal(rateLimitKey('auth', null), 'auth:unknown')
  })
})

describe('evaluateRateLimit', () => {
  it('allows when the post-increment count is within the limit', () => {
    const r = evaluateRateLimit(1, 100)
    assert.equal(r.allowed, true)
    assert.equal(r.remaining, 99)
  })
  it('allows exactly at the limit', () => {
    const r = evaluateRateLimit(100, 100)
    assert.equal(r.allowed, true)
    assert.equal(r.remaining, 0)
  })
  it('blocks once the count exceeds the limit', () => {
    const r = evaluateRateLimit(101, 100)
    assert.equal(r.allowed, false)
    assert.equal(r.remaining, 0)
  })
  it('fails CLOSED by default when the store returns a non-positive count', () => {
    // default is security-first: a store error must not be exploitable
    const r = evaluateRateLimit(0, 100)
    assert.equal(r.allowed, false)
    assert.equal(r.remaining, 0)
  })

  it('fails open only when explicitly asked (low-risk scopes)', () => {
    const r = evaluateRateLimit(0, 100, 'open')
    assert.equal(r.allowed, true)
    assert.equal(r.remaining, 100)
  })

  it('rejects invalid or unrepresentable limits and positive counts', () => {
    for (const value of [NaN, Infinity, 0.5, 2 ** 31, '4', false, undefined, null]) {
      for (const mode of ['open', 'closed'] as const) {
        assert.deepEqual(evaluateRateLimit(value as number, 20, mode), { allowed: false, remaining: 0 })
        assert.deepEqual(evaluateRateLimit(1, value as number, mode), { allowed: false, remaining: 0 })
      }
    }
    for (const limit of [-1, 0]) {
      assert.deepEqual(evaluateRateLimit(0, limit, 'open'), { allowed: false, remaining: 0 })
    }
  })

  it('fails closed when explicitly asked', () => {
    const r = evaluateRateLimit(-1, 100, 'closed')
    assert.equal(r.allowed, false)
  })
})
