import { strict as assert } from 'node:assert'
import { createHash, webcrypto } from 'node:crypto'
import { mock } from 'node:test'
import { fetchOrderProof } from '../../components/orders/order-proof'

describe('Official order proof', () => {
  const source = '%PDF-1.7\nexample'
  const revision = createHash('sha256').update(source).digest('hex')
  const url = '/private-proof.pdf'
  const headers = { 'Content-Type': 'application/pdf' }

  it('returns the exact file for review and download, and rejects changed or expired files', async () => {
    const controller = new AbortController()
    const original = Object.getOwnPropertyDescriptor(globalThis, 'crypto')
    if (!original) Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true })
    let response = new Response(source, { headers })
    const request = mock.method(globalThis, 'fetch', async (path: string, options: RequestInit) => {
      assert.equal(path, url)
      assert.equal(options.cache, 'no-store')
      assert.equal(options.mode, 'same-origin')
      assert.equal(options.redirect, 'error')
      assert.equal(options.referrerPolicy, 'no-referrer')
      assert.equal(options.signal, controller.signal)
      return response
    })
    const read = () => fetchOrderProof(url, revision, controller.signal)
    try {
      assert.equal(await (await read()).text(), source)
      response = new Response(source + 'changed', { headers })
      await assert.rejects(read(), /Proof changed/)
      response = new Response(source, { status: 403, headers })
      await assert.rejects(read(), /Proof unavailable/)
      response = new Response(source)
      await assert.rejects(read(), /Invalid proof/)
      response = new Response('', { headers })
      await assert.rejects(read(), /Invalid proof/)
      response = new Response(source, { headers })
      controller.abort()
      await assert.rejects(read(), { name: 'AbortError' })
    } finally {
      request.mock.restore()
      if (!original) Reflect.deleteProperty(globalThis, 'crypto')
    }
  })
})
