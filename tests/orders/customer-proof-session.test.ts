import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mock } from 'node:test'
import { JSDOM } from 'jsdom'
import { describe, it } from 'mocha'
import * as client from '@/utils/supabase/client'

if (require.main === module) {
  void exercise().catch(error => { console.error(error); process.exitCode = 1 })
} else {
  describe('Private customer order session', () => {
    it('clears open proofs and history, even with a delayed response or restored tab', function () {
      this.timeout(90000)
      execFileSync(process.execPath, ['-r', './tests/setup/register.js', __filename], {
        timeout: 80000, windowsHide: true, stdio: 'pipe',
      })
    })
  })
}

async function exercise() {
  const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://127.0.0.1:3010/', pretendToBeVisual: true })
  for (const key of ['window', 'document', 'HTMLElement', 'Event'] as const) {
    Object.defineProperty(globalThis, key, { configurable: true, value: dom.window[key] })
  }
  const { renderHook, act } = await import('@testing-library/react/pure')
  const { useCustomerOrders } = await import('@/hooks/use-customer-orders')
  const id = randomUUID()
  const alice = { user: { id: randomUUID() } }
  const bob = { user: { id: randomUUID() } }
  let notify!: (type: string, session: typeof alice | null) => void
  const auth = {
    onAuthStateChange(fn: typeof notify) {
      notify = fn
      return { data: { subscription: { unsubscribe() {} } } }
    },
  }
  mock.method(client, 'createClient', () => ({ auth }))
  const pending: Array<(response: Response) => void> = []
  const signals: AbortSignal[] = []
  const viewers: (string | null)[] = []
  mock.method(globalThis, 'fetch', (_url:unknown, options:RequestInit) => {
    assert.equal(options.cache, 'no-store')
    assert.ok(options.signal)
    signals.push(options.signal)
    viewers.push(new Headers(options.headers).get('X-YLS-Viewer'))
    // Simulate a transport that can still deliver bytes after cancellation.
    return new Promise<Response>(resolve => pending.push(resolve))
  })
  for (const detail of [true, false]) {
    const view = renderHook(() => useCustomerOrders(detail ? id : undefined))
    const body = (url = '/api/orders/' + id + '/proof') => {
      const order = { id, status:'submitted', displayStatus:'submitted', proofUrl:url, submittedAt:null, total:7,
        paymentStatus:'authorized', amountCaptured:null, amountAuthorized:7, proofApprovedAt:null,
        mailClass:null, postageType:null, trackingNumber:null, trackingCarrier:null, recordCount:1 }
      return Response.json(detail ? { order } : { orders:[order], next:null },
        { headers:{'X-YLS-Viewer':'matched'} })
    }
    const finish = async (result: Response) => act(async () => { pending.shift()!(result) })
    const empty = () => assert.equal(view.result.current.orders.length, 0)
    act(() => notify('INITIAL_SESSION', alice))
    assert.equal(viewers.at(-1),alice.user.id)
    await finish(body())
    assert.equal(view.result.current.orders[0].id, id)
    act(() => { window.dispatchEvent(new dom.window.PageTransitionEvent('pagehide', { persisted: true })) })
    empty()
    act(() => { window.dispatchEvent(new dom.window.PageTransitionEvent('pageshow', { persisted: true })) })
    const restoring = signals.at(-1)
    act(() => notify('SIGNED_IN', bob))
    assert.ok(restoring?.aborted)
    assert.equal(viewers.at(-1),bob.user.id)
    await finish(body())
    empty()
    await finish(new Response(null, { status: 404 }))
    empty()
    act(() => notify('SIGNED_IN', alice))
    await finish(body())
    assert.equal(view.result.current.orders.length, 1)
    act(() => notify('SIGNED_OUT', null))
    empty()
    assert.equal(view.result.current.account, null)
    act(() => notify('SIGNED_IN', bob))
    act(() => notify('SIGNED_OUT', null))
    await finish(body())
    empty()
    act(() => notify('SIGNED_IN', alice))
    await finish(body('https://storage.invalid/old-link'))
    empty()
    assert.ok(view.result.current.error)
    act(() => { void view.result.current.load() })
    await finish(Response.json(await body().json()))
    empty()
    assert.ok(view.result.current.error)
    act(() => notify('SIGNED_IN', bob))
    await finish(Response.json({ error:'Account changed' }, {status:409}))
    empty()
    assert.ok(view.result.current.error)
    view.unmount()
    assert.equal(pending.length, 0)
  }
  dom.window.close()
}
