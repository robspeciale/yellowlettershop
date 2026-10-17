import { describe, it } from 'mocha'
import { strict as assert } from 'assert'
import { isSafeOutboundUrl } from '../../../lib/security/safe-fetch-url'

describe('isSafeOutboundUrl', () => {
  it('allows public https URLs', () => {
    assert.equal(isSafeOutboundUrl('https://files.example.com/img.png'), true)
  })

  it('blocks cloud metadata and loopback (SSRF)', () => {
    assert.equal(isSafeOutboundUrl('http://169.254.169.254/latest/meta-data'), false)
    assert.equal(isSafeOutboundUrl('http://127.0.0.1:54321/'), false)
    assert.equal(isSafeOutboundUrl('http://localhost/admin'), false)
    assert.equal(isSafeOutboundUrl('http://10.0.0.8/secret'), false)
    assert.equal(isSafeOutboundUrl('http://[::1]/'), false)
  })

  it('blocks credentials and non-http schemes', () => {
    assert.equal(isSafeOutboundUrl('https://user:pass@example.com/'), false)
    assert.equal(isSafeOutboundUrl('file:///etc/passwd'), false)
  })
})

describe('isSafeOutboundUrl (review hardening)', () => {
  it('blocks IPv4-mapped IPv6, unspecified and CGNAT addresses', () => {
    assert.equal(isSafeOutboundUrl('http://[::ffff:127.0.0.1]/'), false)
    assert.equal(isSafeOutboundUrl('http://[::ffff:169.254.169.254]/latest'), false)
    assert.equal(isSafeOutboundUrl('http://[::]/'), false)
    assert.equal(isSafeOutboundUrl('http://100.64.1.1/'), false)
  })

  it('blocks decimal / hex IPv4 spellings of loopback', () => {
    assert.equal(isSafeOutboundUrl('http://2130706433/'), false)
    assert.equal(isSafeOutboundUrl('http://0x7f.1/'), false)
  })

  it('still allows public IPv6 and public hosts', () => {
    assert.equal(isSafeOutboundUrl('http://[2606:4700::1111]/x.png'), true)
    assert.equal(isSafeOutboundUrl('https://cdn.example.com/t.jpg'), true)
  })
})
