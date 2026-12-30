import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { mock } from 'node:test'
import { describe, it } from 'mocha'
import { JSDOM } from 'jsdom'
import { createElement } from 'react'
import * as client from '@/utils/supabase/client'

// Radix and React DOM bind to the first document they see. Keep this test independent
// of which dashboard or designer tests ran before it.
if (require.main === module) {
  void exercise().catch(error => { console.error(error); process.exitCode = 1 })
} else {
  describe('Shared browser login', () => {
    it('discards credentials on success, dismissal, sign-out and page exit', function () {
      // Allow a cold TypeScript and DOM process to start on the Windows runner.
      this.timeout(90000)
      execFileSync(process.execPath, ['-r', './tests/setup/register.js', __filename], { timeout: 80000 })
    })
  })
}

async function exercise() {
  const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://127.0.0.1:3010/', pretendToBeVisual: true })
  for (const key of ['window','document','Node','NodeFilter','HTMLElement','HTMLInputElement',
    'MutationObserver','CustomEvent','Event','getComputedStyle','requestAnimationFrame','cancelAnimationFrame'] as const) {
    Object.defineProperty(globalThis, key, { configurable: true, value: dom.window[key] })
  }
  // JSDOM has no layout. The Radix checkbox observes its dimensions.
  Object.defineProperty(globalThis, 'ResizeObserver', { value: class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } })
  const { render, fireEvent, act } = await import('@testing-library/react/pure')
  let params = new URLSearchParams('auth=login&redirectedFrom=/dashboard/orders')
  const pushed: string[] = []
  let refreshes = 0
  const router = { push: (url: string) => pushed.push(url), replace: () => {}, refresh: () => { refreshes++ } }
  await import('next/navigation')
  const navigation = require.cache[require.resolve('next/navigation')]
  assert(navigation)
  navigation.exports = { useRouter: () => router, usePathname: () => '/', useSearchParams: () => params }
  let notify!: (event: string) => void
  let valid = false
  const auth = {
    onAuthStateChange: (listener: typeof notify) => {
      notify = listener
      return { data: { subscription: { unsubscribe() {} } } }
    },
    signInWithPassword: async () => ({ error: valid ? null : { message: 'Try again' } }),
  }
  mock.method(client, 'createClient', () => ({ auth }))
  const { AuthFlowModalController } = await import('@/components/auth/auth-flow-modal/index')
  const view = render(createElement(AuthFlowModalController))
  const field = (label: string) => {
    const element = view.getByLabelText(label)
    assert(element instanceof HTMLInputElement)
    return element
  }
  const login = () => field('Email Address')
  const password = () => field('Password')
  const remember = () => view.getByRole('checkbox')
  const assertEmpty = () => {
    assert.equal(login().value, '')
    assert.equal(password().value, '')
    assert.equal(password().type, 'password')
    assert.equal(remember().getAttribute('aria-checked'), 'false')
  }
  const fill = () => {
    assertEmpty()
    fireEvent.change(login(), { target: { value: 'fictional@example.invalid' } })
    fireEvent.change(password(), { target: { value: 'fictional input' } })
    fireEvent.click(remember())
    fireEvent.click(view.getByRole('button', { name: 'Show password' }))
    assert.equal(password().type, 'text')
    assert.equal(password().value, 'fictional input')
    assert.equal(remember().getAttribute('aria-checked'), 'true')
  }
  const navigate = (query: string) => {
    params = new URLSearchParams(query)
    view.rerender(createElement(AuthFlowModalController))
  }
  try {
    fill()
    const submit = () => fireEvent.click(view.getByRole('button', { name: 'Sign In' }))
    await act(async () => { submit() })
    assert(view.getByText('Try again'))
    assert.equal(login().value, 'fictional@example.invalid')
    valid = true
    await act(async () => { submit() })
    assert.deepEqual(pushed, ['/dashboard/orders'])
    navigate('auth=login')
    assertEmpty()
    fill()
    act(() => notify('TOKEN_REFRESHED'))
    assert.equal(refreshes, 0)
    assert.equal(password().value, 'fictional input')
    act(() => notify('SIGNED_OUT'))
    assert.equal(refreshes, 1)
    assertEmpty()
    fill()
    fireEvent.click(view.getByRole('button', { name: 'Close' }))
    navigate('auth=login')
    assertEmpty()
    fill()
    navigate('')
    navigate('auth=login')
    assertEmpty()
    fill()
    act(() => { window.dispatchEvent(new dom.window.Event('pagehide')) })
    assertEmpty()
  } finally {
    view.unmount()
    dom.window.close()
  }
}
