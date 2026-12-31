import assert from 'node:assert/strict'
import * as React from 'react'
import * as jsxRuntime from 'react/jsx-runtime'
import { loadIsolatedRoute } from '../helpers/isolated-route'
import { createReactDomHarness } from '../helpers/react-dom-harness'

type RedirectModule = typeof import('../../components/auth/AuthenticatedRedirect')
type AuthStatus = { isLoading: boolean; isAuthenticated: boolean }

describe('AuthenticatedRedirect Hook lifecycle', () => {
  let page: ReturnType<typeof createReactDomHarness>

  beforeEach(() => { page = createReactDomHarness() })
  afterEach(() => { page.dispose() })

  function setup(initial: AuthStatus, failure?: 'auth' | 'router') {
    let status = initial
    const targets: string[] = []
    const warnings: unknown[][] = []
    const router = { replace: (target: string) => targets.push(target) }
    const useAuth = () => {
      React.useState(0)
      if (failure === 'auth') throw new Error('Preview has no auth configuration')
      return status
    }
    const { AuthenticatedRedirect } = loadIsolatedRoute<RedirectModule>(
      'components/auth/AuthenticatedRedirect.tsx', {
        react: React,
        'react/jsx-runtime': jsxRuntime,
        '@/hooks/use-auth': { useAuth },
        'next/navigation': { useRouter: () => {
          React.useState(0)
          if (failure === 'router') throw new Error('Preview has no router provider')
          return router
        } },
      }, { console: { ...console, warn: (...values) => warnings.push(values) } },
    )
    return {
      targets,
      warnings,
      render(next: AuthStatus = status, props: React.ComponentProps<typeof AuthenticatedRedirect> = {}) {
        status = next
        page.render(React.createElement(AuthenticatedRedirect, props))
      },
    }
  }

  it('waits for auth resolution and redirects only authenticated users', () => {
    const redirect = setup({ isLoading: true, isAuthenticated: false })
    redirect.render()
    assert.deepEqual(redirect.targets, [])
    redirect.render({ isLoading: false, isAuthenticated: false })
    assert.deepEqual(redirect.targets, [])
    redirect.render({ isLoading: false, isAuthenticated: true })
    assert.deepEqual(redirect.targets, ['/dashboard'])
    redirect.render({ isLoading: false, isAuthenticated: false })
    assert.deepEqual(redirect.targets, ['/dashboard'])
    redirect.render({ isLoading: false, isAuthenticated: true }, { redirectTo: '/account' })
    assert.deepEqual(redirect.targets, ['/dashboard', '/account'])
    assert.equal(page.container.textContent, '')
  })

  it('keeps loading optional and removes it when auth resolves', () => {
    const redirect = setup({ isLoading: true, isAuthenticated: false })
    redirect.render()
    assert.equal(page.container.textContent, '')
    redirect.render(undefined, { showLoading: true })
    assert.equal(page.container.textContent, 'Loading...')
    redirect.render({ isLoading: false, isAuthenticated: false }, { showLoading: true })
    assert.equal(page.container.textContent, '')
  })

  for (const failure of ['auth', 'router'] as const) {
    it(`keeps a ${failure}-less preview mounted without a render loop`, () => {
      const redirect = setup({ isLoading: false, isAuthenticated: true }, failure)
      const originalError = console.error
      const renderErrors: unknown[][] = []
      console.error = (...values) => { renderErrors.push(values) }
      try {
        redirect.render()
        redirect.render()
      } finally {
        console.error = originalError
      }
      assert.equal(page.container.textContent, '')
      assert.deepEqual(redirect.targets, [])
      assert.equal(redirect.warnings.length, 1)
      assert.equal(redirect.warnings[0][0], 'Auth redirect error:')
      assert.equal(renderErrors.length, 1)
      assert.match(String(renderErrors[0][0]), /RedirectWhenAuthenticated/)
    })
  }
})
