import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { dispatchControls, dispatchTransition } from '@/lib/orders/dispatch-controls'

if (require.main === module) {
  void staffPanel().catch(error => { console.error(error); process.exitCode = 1 })
} else describe('Staff dispatch recovery controls', () => {
  const failed = { id: 'example', status: 'failed', package: null }
  it('holds legacy attempts even when new submissions are allowed', () => {
    for (const enabled of [false, true]) {
      assert.equal(dispatchControls({ ...failed, status: 'in_production', package: {} }, 'processing', enabled), 'review')
      const shipped = { ...failed, status: 'shipped', package: { shipmentNotice: 'pending' } }
      assert.equal(dispatchControls(shipped, 'shipped', enabled), 'review')
    }
  })
  it('requires current release evidence and a consistent order stage', () => {
    const verified = { productionVerified: true }
    for (const enabled of [true, false]) {
      for (const status of ['accepted', 'in_production', 'shipped', 'delivered']) {
        const shipmentNotice = ['shipped', 'delivered'].includes(status) ? 'sent' : undefined
        const order = status === 'shipped' ? 'shipped' : status === 'delivered' ? 'completed' : 'processing'
        const attempt = { ...failed, status, package: { ...verified, shipmentNotice },
          dispatched_at: '2026-01-01T00:00:00Z', shipped_at: shipmentNotice ? '2026-01-02T00:00:00Z' : null,
          delivered_at: status === 'delivered' ? '2026-01-03T00:00:00Z' : null }
        assert.equal(dispatchControls(attempt, order, enabled), 'normal')
        assert.equal(dispatchTransition(attempt, 'failed', '', ''), null)
        assert.equal(dispatchTransition(attempt, 'accepted', '', ''), null)
        if (shipmentNotice) {
          for (const shipped_at of [null, 'bad date', '2025-01-02T00:00:00Z']) {
            assert.equal(dispatchControls({ ...attempt, shipped_at }, order, enabled), 'review')
          }
        }
        for (const flag of [undefined, false, null, 1, 'true']) {
          const held = { ...attempt, package: { ...attempt.package, productionVerified: flag as boolean } }
          assert.equal(dispatchControls(held, order, enabled), 'review')
          assert.equal(dispatchTransition(held, 'shipped', 'stale', 'carrier'), null)
        }
        assert.equal(dispatchControls(attempt, 'failed', enabled), 'review')
        assert.equal(dispatchControls({ ...attempt, package: { ...attempt.package, reviewHold: 'production' } },
          order, enabled), 'review')
      }
    }
    for (const status of ['sending', 'sent', 'unknown', 'printed', 'complete', '__proto__', 'constructor', '']) {
      const attempt = { ...failed, status, package: verified }
      assert.equal(dispatchControls(attempt, 'processing', true), 'review')
      assert.equal(dispatchTransition(attempt, 'shipped', '', ''), null)
    }
    for (const stale of [{ shipmentNotice: 'sent' }, { safeToRetry: true }, { retryStage: 'file_staging' }]) {
      const attempt = { ...failed, status: 'accepted', package: { ...verified, ...stale } }
      assert.equal(dispatchControls(attempt, 'processing', true), 'review')
    }
  })
  it('offers a retry only after the server confirms the attempt is safe', () => {
    assert.equal(dispatchControls(null, null), 'review')
    assert.equal(dispatchControls(null, 'processing'), 'disabled')
    assert.equal(dispatchControls(null, 'processing', true), 'new')
    assert.equal(dispatchControls(null, 'completed'), 'unavailable')
    assert.equal(dispatchControls(failed, 'processing'), 'review')
    assert.equal(dispatchControls({ ...failed, package: { safeToRetry: true } }, 'processing'), 'review')
    const retry = { ...failed, package: { safeToRetry: true, retryStage: 'file_staging' } }
    for (const reviewHold of ['production', 'excluded_address']) {
      assert.equal(dispatchControls({ ...retry, package: { ...retry.package, reviewHold } }, 'processing'), 'review')
    }
    assert.equal(dispatchControls(retry, 'processing'), 'disabled')
    assert.equal(dispatchControls(retry, 'processing', true), 'retry')
    assert.equal(dispatchControls(retry, 'canceled'), 'review')
  })
  it('keeps proof-only attempts on hold regardless of submission availability or shipment state', () => {
    const details = { proofOnly: true, productionVerified: true, safeToRetry: true,
      retryStage: 'file_staging', shipmentNotice: 'pending' }
    for (const status of ['sending', 'sent', 'accepted', 'in_production', 'failed', 'shipped', 'delivered']) {
      for (const enabled of [true, false]) {
        const attempt = { ...failed, status, package: details }
        assert.equal(dispatchControls(attempt, 'processing', enabled), 'proof-only')
        assert.equal(dispatchTransition(attempt, 'shipped', '', ''), null)
      }
    }
  })
  it('binds the update to the selected attempt and strips new tracking during recovery', () => {
    const shipped = { ...failed, status: 'shipped', package: { productionVerified: true, shipmentNotice: 'pending' } }
    assert.equal(dispatchControls(shipped, 'processing'), 'resume-shipped')
    assert.deepEqual(dispatchTransition(shipped, 'shipped', 'stale', 'carrier'), { dispatchId: 'example', status: 'shipped' })
    assert.deepEqual(dispatchTransition({ ...shipped, status: 'in_production', package: { productionVerified: true } },
      'shipped', ' A ', ' USPS '),
      { dispatchId: 'example', status: 'shipped', trackingNumber: 'A', trackingCarrier: 'USPS' })
    for (const shipmentNotice of ['sending', 'review', undefined]) {
      assert.equal(dispatchControls({ ...shipped, package: { ...shipped.package, shipmentNotice } }, 'shipped'), 'review')
    }
    const delivered = { ...shipped, status: 'delivered' }
    assert.equal(dispatchControls(delivered, 'shipped'), 'review')
    assert.equal(dispatchControls({ ...delivered, package: { ...shipped.package, shipmentNotice: 'sent' } }, 'shipped'), 'resume-delivered')
    assert.equal(dispatchControls(delivered, 'completed'), 'review')
  })
  it('withholds unverified tracking and actions in the rendered staff panel', function () {
    this.timeout(45000)
    const result = execFileSync(process.execPath, ['-r', './tests/setup/register.js', __filename], {
      timeout: 40000, windowsHide: true, encoding: 'utf8', stdio: 'pipe',
    })
    assert.match(result, /Verified staff dispatch controls/)
  })
})

// Isolate the browser globals and the local auth substitute from all other suites.
async function staffPanel() {
  const { JSDOM } = await import('jsdom')
  const dom = new JSDOM('<body></body>', { url: 'http://127.0.0.1:3010/', pretendToBeVisual: true })
  for (const key of ['window', 'document', 'HTMLElement', 'Node', 'MutationObserver', 'Event', 'getComputedStyle',
    'Element', 'DocumentFragment', 'NodeFilter', 'HTMLSelectElement', 'CustomEvent'] as const) {
    Object.defineProperty(globalThis, key, { value: dom.window[key], configurable: true })
  }
  const viewer = randomUUID()
  const listeners = new Set<(event: string, session: {user:{id:string}} | null) => void>()
  let identity:string = viewer
  let delaySession = false, resumeSession:(() => void) | undefined
  const auth = {
    async getSession() {
      const id = identity
      if (delaySession) await new Promise<void>(resolve=>{resumeSession=resolve})
      return { data: { session: { user:{ id }, access_token: 'fictional' } }, error:null }
    },
    onAuthStateChange(fn: (event: string, session: {user:{id:string}} | null) => void) {
      listeners.add(fn)
      return { data: { subscription:{ unsubscribe() { listeners.delete(fn) } } } }
    },
  }
  const client = require.resolve('@/utils/supabase/client')
  require.cache[client] = { id: client, filename: client, loaded: true, exports: { createClient: () => ({ auth }) } } as NodeModule
  const attempt = {
    id: randomUUID(), vendor_id: randomUUID(), status: 'in_production', package: {},
    dispatched_at: new Date(Date.now() - 3600000).toISOString(),
  }
  const legacy = { ...attempt, tracking_number: 'FOR-REVIEW', shipped_at: attempt.dispatched_at }
  let orderId = randomUUID()
  let result: unknown
  let lookups = 0, reviews = 0, changes = 0
  let interrupted = false, enableTestVendor=false, lostPost=false
  const vendor={id:attempt.vendor_id,name:'Fictional proof desk',vendorType:['print'],isActive:true}
  const sent:AbortSignal[]=[]
  let answerPost:(()=>void) | undefined
  let unexpected = 0
  let delayFirst = false
  let finish: (() => void) | undefined
  globalThis.fetch = async (url, options) => {
    if (!options?.signal || options.mode!=='same-origin' || options.cache!=='no-store' || options.redirect!=='error' ||
        new Headers(options.headers).get('Authorization')!=='Bearer fictional') {
      unexpected++
      throw Error('Missing session boundary')
    }
    if (lostPost && url === '/api/admin/orders/' + orderId + '/dispatch' && options.method==='POST') {
      sent.push(options.signal)
      return new Promise<Response>(resolve=>{
        answerPost=()=>resolve(Response.json({dispatchId:randomUUID(),vendorId:vendor.id,recordCount:20}))
      })
    }
    if (interrupted && url === '/api/admin/orders/' + orderId + '/dispatch' && options?.method==='PATCH') {
      changes++
      throw Error('Fictional lost reply')
    }
    if ((options?.method ?? 'GET') === 'GET') {
      if (url === '/api/admin/orders/' + orderId + '/dispatch') {
        if (!delayFirst) return Response.json(result)
        delayFirst = false
        return new Promise<Response>(resolve => {
          finish = () => resolve(Response.json({ orderStatus: 'processing', dispatch: { ...attempt, package: verified } }))
        })
      }
      if (url === '/api/vendors?type=print&status=active') { lookups++; return Response.json(enableTestVendor?[vendor]:[]) }
    }
    unexpected++
    throw Error('Unexpected request in a read-only simulation')
  }
  const { createElement } = await import('react')
  const { act, render, cleanup } = await import('@testing-library/react/pure')
  const { OrderDispatchPanel } = await import('@/components/admin/orders/order-dispatch-panel')
  const view = render(createElement('div'))
  const panel = () => createElement(OrderDispatchPanel, { orderId, viewer, onReview:()=>{reviews++} })
  const show = async (dispatch: unknown, orderStatus: string, mailingReview?: string) => {
    orderId = randomUUID()
    result = { orderStatus, dispatch, mailingReview, submissionEnabled: enableTestVendor }
    view.rerender(panel())
    await act(async () => {})
    assert.doesNotMatch(view.container.textContent ?? '', /Loading fulfillment|Could not verify fulfillment/)
  }
  const held = () => {
    assert.doesNotMatch(view.container.textContent ?? '', /FOR-REVIEW|Mailed:|Delivered:|In production|Tracking:/)
    assert.equal(view.queryAllByRole('textbox').length, 0)
    const buttons = view.getAllByRole('button')
    assert.equal(buttons.length, 1)
    assert.match(buttons[0].textContent ?? '', /Refresh/)
  }
  const verified = { productionVerified: true }
  try {
    await show(legacy, 'processing')
    held()
    assert.match(view.container.textContent ?? '', /release/i)
    await show({ ...legacy, status: 'sending' }, 'processing')
    held()
    await show({ ...legacy, status: 'shipped', package: { shipmentNotice: 'pending' } }, 'shipped')
    held()
    await show({ ...legacy, status: 'unknown', package: verified }, 'processing')
    held()
    await show({ ...legacy, package: { ...verified, proofOnly: true } }, 'processing')
    held()
    assert.ok(view.getByText(/Proof only/))
    await show({ ...legacy, package: verified }, 'processing', 'sender')
    held()
    assert.ok(view.getByText(/Check sender/))
    // Two refreshes for one order. The older affirmative reply must not
    // displace a newer hold or start a vendor lookup.
    const refresh = view.getByRole('button', { name: 'Refresh status' })
    delayFirst = true
    await act(async () => { refresh.click(); refresh.click() })
    assert.ok(finish)
    held()
    await act(async () => { finish?.() })
    held()
    assert.ok(view.getByText(/Check sender/))
    assert.equal(lookups, 0)
    await show({ ...attempt, status: 'sending', package: verified }, 'processing')
    held()
    await show({ ...attempt, status: 'shipped', package: { ...verified, shipmentNotice: 'sent' } }, 'shipped')
    held()
    await show({ ...attempt, package: verified, status: 'accepted' }, 'processing')
    assert.ok(view.getByRole('button', { name: 'Mark in production' }))
    assert.equal(view.queryByRole('button', { name:'Mark failed' }), null)
    await show({ ...attempt, package: verified }, 'processing')
    assert.ok(view.getByRole('button', { name: 'Mark mailed' }))
    assert.equal(view.queryByRole('button', { name:'Mark failed' }), null)
    assert.ok(view.getByRole('textbox', { name:'Tracking number (optional)' }))
    assert.ok(view.getByRole('textbox', { name:'Carrier (optional)' }))
    assert.equal(view.getAllByRole('textbox').length, 2)
    await show({ ...legacy, status: 'shipped', package: { ...verified, shipmentNotice: 'pending' } }, 'processing')
    assert.ok(view.getByRole('button', { name: 'Resume shipment update' }))
    assert.doesNotMatch(view.container.textContent ?? '', /FOR-REVIEW|Mailed|Delivered/)
    await show({ ...legacy, status: 'shipped', package: { ...verified, shipmentNotice: 'sent' } }, 'shipped')
    assert.ok(view.getByRole('button', { name: 'Mark delivered' }))
    assert.ok(view.getByText('FOR-REVIEW'))
    await show({ ...legacy, status: 'delivered', delivered_at: attempt.dispatched_at,
      package: { ...verified, shipmentNotice: 'sent' } }, 'shipped')
    assert.ok(view.getByRole('button', { name: 'Finish delivery update' }))
    assert.doesNotMatch(view.container.textContent ?? '', /FOR-REVIEW|Mailed|Delivered/)
    await show({ ...legacy, status: 'delivered', delivered_at: attempt.dispatched_at,
      package: { ...verified, shipmentNotice: 'sent' } }, 'completed')
    assert.ok(view.getByText('Delivered'))
    assert.ok(view.getByText('FOR-REVIEW'))
    const reviewed = reviews
    await show(null,'submitted')
    assert.equal(reviews,reviewed)
    await show(null,'processing','excluded')
    const reportedHold = reviews > reviewed

    for (const method of ['PATCH','POST']) for (const exit of ['unmount','order','viewer','hidden','sign-out','switch']) {
      enableTestVendor=method==='POST'
      const active = { ...attempt, package:verified }
      await show(enableTestVendor?null:active,'processing')
      const button = view.getByRole('button', {name:enableTestVendor?'Dispatch to vendor':'Mark mailed'})
      delaySession=true
      resumeSession=undefined
      await act(async()=>{button.click()})
      const finishSession = resumeSession as (()=>void) | undefined
      assert.ok(finishSession,exit)
      delaySession=false
      await act(async()=>{
        if (exit==='order') {
          orderId=randomUUID()
          result={orderStatus:'submitted',dispatch:null}
          view.rerender(panel())
        } else if (exit==='unmount') view.rerender(createElement('div'))
        else if (exit==='viewer') view.rerender(createElement(OrderDispatchPanel,{orderId,viewer:randomUUID()}))
        else if (exit==='hidden') window.dispatchEvent(new dom.window.PageTransitionEvent('pagehide',{persisted:true}))
        else {
          identity=randomUUID()
          for (const listener of listeners) listener(exit==='switch'?'SIGNED_IN':'SIGNED_OUT',
            exit==='switch'?{user:{id:identity}}:null)
        }
      })
      await act(async()=>{finishSession()})
      identity=viewer
      assert.equal(unexpected,0,method+' '+exit)
      assert.equal(view.queryByRole('button',{name:/Mark mailed|Dispatch to vendor/}),null,exit)
    }
    enableTestVendor=false
    assert.ok(reportedHold)
    await show({ ...attempt, package:verified },'processing')
    identity=randomUUID()
    await act(async()=>{view.getByRole('button',{name:'Mark mailed'}).click()})
    identity=viewer
    assert.equal(unexpected,0)

    await show({ ...attempt, package:verified },'processing')
    interrupted=true
    const apply=view.getByRole('button',{name:'Mark mailed'})
    await act(async()=>{ apply.click(); apply.click() })
    assert.equal(changes,1)
    assert.match(view.container.textContent ?? '',/unconfirmed/i)
    await act(async()=>{
      window.dispatchEvent(new dom.window.PageTransitionEvent('pagehide',{persisted:true}))
      view.rerender(createElement('div'))
    })
    await act(async()=>{view.rerender(panel())})
    assert.match(view.container.textContent ?? '',/unconfirmed/i)
    assert.equal(view.queryByRole('button',{name:'Mark mailed'}),null)
    assert.equal(changes,1)
    enableTestVendor=true
    await show(null,'processing')
    lostPost=true
    const submit=view.getByRole('button',{name:'Dispatch to vendor'})
    await act(async()=>{submit.click();submit.click()})
    assert.equal(sent.length,1)
    assert.ok(answerPost)
    await act(async()=>{
      window.dispatchEvent(new dom.window.PageTransitionEvent('pagehide',{persisted:true}))
      view.rerender(createElement('div'))
    })
    assert.ok(sent[0].aborted)
    await act(async()=>{view.rerender(panel());answerPost?.()})
    assert.match(view.container.textContent ?? '',/unconfirmed/i)
    assert.equal(view.queryByRole('button',{name:'Dispatch to vendor'}),null)
    assert.equal(sent.length,1)
    assert.equal(unexpected, 0)
    console.log('Verified staff dispatch controls')
  } finally {
    cleanup()
    assert.equal(listeners.size,0)
    dom.window.close()
  }
}
