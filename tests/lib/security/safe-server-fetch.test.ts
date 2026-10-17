import { describe, it, afterEach } from 'mocha'
import { strict as assert } from 'assert'
import { resolvesToPublicAddress, safeServerFetch } from '../../../lib/security/safe-server-fetch'

const publicDns = async () => [{ address: '93.184.216.34' }]
const privateDns = async () => [{ address: '169.254.169.254' }]
const mixedDns = async () => [{ address: '93.184.216.34' }, { address: '10.0.0.5' }]

const realFetch = globalThis.fetch

describe('safeServerFetch (SSRF via DNS / redirect)', () => {
  afterEach(() => {
    globalThis.fetch = realFetch
  })

  it('refuses a public-looking hostname that resolves to a private address', async () => {
    assert.equal(await resolvesToPublicAddress('https://evil.example/x.png', privateDns), false)
    assert.equal(await resolvesToPublicAddress('https://evil.example/x.png', mixedDns), false)
    assert.equal(await resolvesToPublicAddress('https://ok.example/x.png', publicDns), true)
  })

  it('does not follow redirects (30x to metadata is refused)', async () => {
    let seenRedirect: RequestRedirect | undefined
    globalThis.fetch = (async (_url: string, init?: RequestInit) => {
      seenRedirect = init?.redirect
      return new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/' } })
    }) as typeof fetch
    const res = await safeServerFetch('https://ok.example/x.png', {}, publicDns)
    assert.equal(res, null)
    assert.equal(seenRedirect, 'manual')
  })

  it('returns the response for a legit public image URL', async () => {
    globalThis.fetch = (async () => new Response(new Uint8Array([0xff, 0xd8]), { status: 200 })) as typeof fetch
    const res = await safeServerFetch('https://ok.example/x.jpg', {}, publicDns)
    assert.ok(res)
    assert.equal(res!.status, 200)
  })

  it('never calls fetch for a private literal', async () => {
    let called = false
    globalThis.fetch = (async () => {
      called = true
      return new Response('x')
    }) as typeof fetch
    assert.equal(await safeServerFetch('http://127.0.0.1:54321/', {}, publicDns), null)
    assert.equal(called, false)
  })
})
