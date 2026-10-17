import { describe, it } from 'mocha'
import { strict as assert } from 'assert'
import { clientIp, rateLimitIdentifier } from '../../../lib/security/client-ip'

describe('clientIp', () => {
  it('uses the first X-Forwarded-For hop', () => {
    const req = new Request('http://localhost/api', {
      headers: { 'x-forwarded-for': '203.0.113.9, 10.0.0.1' },
    })
    assert.equal(clientIp(req), '203.0.113.9')
  })

  it('falls back to unknown', () => {
    assert.equal(clientIp(new Request('http://localhost/api')), 'unknown')
  })
})

describe('rateLimitIdentifier', () => {
  it('keys authed requests by user, so customers sharing an IP do not throttle each other', () => {
    const req = new Request('http://localhost/api', { headers: { 'x-forwarded-for': '203.0.113.9' } })
    assert.equal(rateLimitIdentifier(req, 'user-a'), 'user:user-a')
    assert.equal(rateLimitIdentifier(req, 'user-b'), 'user:user-b')
  })

  it('a spoofed X-Forwarded-For does not change an authed user bucket', () => {
    const a = new Request('http://localhost/api', { headers: { 'x-forwarded-for': '1.1.1.1' } })
    const b = new Request('http://localhost/api', { headers: { 'x-forwarded-for': '2.2.2.2' } })
    assert.equal(rateLimitIdentifier(a, 'u'), rateLimitIdentifier(b, 'u'))
  })

  it('falls back to IP when there is no user', () => {
    const req = new Request('http://localhost/api', { headers: { 'x-forwarded-for': '203.0.113.9' } })
    assert.equal(rateLimitIdentifier(req), 'ip:203.0.113.9')
  })
})
