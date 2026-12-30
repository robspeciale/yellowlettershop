'use client'

import { useMemo, type ReactNode } from 'react'
import { viewerHeader } from '@/lib/orders/history-page'
import { PrivateAccount, usePrivateAccount } from '@/components/auth/private-account'

export function PrivateDraftSession({ children }: { children: ReactNode }) {
  return <PrivateAccount closedTitle="This draft is closed">{children}</PrivateAccount>
}

export function useDraftSession() {
  const account = usePrivateAccount()
  return useMemo(() => {
    const { owner, signal, token, end } = account
    // A queued autosave must never borrow a new user's cookies. The server
    // verifies the explicit token before reading or writing the owner's data.
    // beforeSend runs after the login check, when nothing can delay the write.
    async function request(path: string, options: RequestInit = {}, beforeSend?: () => void) {
      const method = (options.method ?? 'GET').toUpperCase()
      const priceRequest = (path === '/api/orders/catalog' && method === 'GET') ||
        (path === '/api/orders/calculate-pricing' && method === 'POST')
      const previewRead = method === 'GET' &&
        /^\/api\/design\/preview\?id=[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(path)
      const validationRequest = method === 'POST' && (path === '/api/accuzip/upload' ||
        /^\/api\/accuzip\/results\/[0-9a-f]{8}-[0-9a-f]{4}-[45][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(path))
      const cardRequest = path === '/api/contact-cards' && (method === 'GET' || method === 'POST')
      const checkoutRequest = (method === 'GET' && path === '/api/payments/methods') ||
        (method === 'POST' && ['/api/payments/setup-intent', '/api/payments/intent',
          '/api/payments/authorize', '/api/orders/submit'].includes(path))
      const sampleRequest = path === '/api/designer/recipients' && method === 'POST'
      if (!sampleRequest && !validationRequest && !priceRequest && !previewRead && !cardRequest && !checkoutRequest && !/^\/api\/(design\/(preview|save)|orders\/(upload-list|proof(\/approve)?|drafts(\/[a-f0-9-]{36})?))$/.test(path)) {
        throw Error('Unexpected draft request')
      }
      const pending = options.signal ? AbortSignal.any([signal, options.signal]) : signal
      const access = await token(pending)
      pending.throwIfAborted()
      const headers = new Headers(options.headers)
      headers.set('Authorization', 'Bearer ' + access)
      const checkout = checkoutRequest || (method === 'POST' &&
        ['/api/orders/proof/approve', '/api/orders/proof', '/api/design/preview'].includes(path))
      if (checkout || sampleRequest || validationRequest || path === '/api/orders/upload-list' || path === '/api/orders/drafts' ||
          path.startsWith('/api/orders/drafts/')) {
        headers.set(viewerHeader, owner)
      }
      beforeSend?.()
      const response = await fetch(path, { ...options, headers, signal: pending, mode: 'same-origin', redirect: 'error', cache: 'no-store' })
      pending.throwIfAborted()
      if (response.status === 401) end()
      else if (checkout || sampleRequest || previewRead) {
        // The active account may change before its auth event arrives.
        await token(pending)
        if (!previewRead && response.ok && response.headers.get(viewerHeader) !== 'matched') {
          end()
          throw Error('Check the current account.')
        }
      }
      return response
    }

    async function verifyOwner() {
      await token(signal)
      signal.throwIfAborted()
    }
    return { owner, signal, request, verifyOwner }
  }, [account])
}
