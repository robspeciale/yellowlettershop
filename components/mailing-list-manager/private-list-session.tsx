'use client'

import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { SWRConfig } from 'swr'
import { createClient } from '@supabase/supabase-js'
import { PrivateAccount, usePrivateAccount } from '@/components/auth/private-account'

type Account = ReturnType<typeof usePrivateAccount>

// Explicitly bind table requests to this login. Never switch to the next
// browser session when an older operation is still waiting for a credential.
export function listClient(account: Account) {
  const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!)
  return createClient(url.href, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    accessToken: () => account.token(),
    global: {
      fetch: async (input, init) => {
        const target = new URL(input instanceof Request ? input.url : input.toString())
        if (target.origin !== url.origin || !target.pathname.startsWith('/rest/v1/')) {
          throw Error('Unexpected list destination')
        }
        const signal = init?.signal ? AbortSignal.any([account.signal, init.signal]) : account.signal
        signal.throwIfAborted()
        const response = await fetch(input, { ...init, redirect: 'error', cache: 'no-store', signal })
        signal.throwIfAborted()
        if (response.status === 401) account.end()
        // Catch an account change between dispatch and the response, even
        // if the old tab never received the auth notification.
        await account.token(signal)
        signal.throwIfAborted()
        return response
      },
    },
  })
}

type ListSession = Pick<Account, 'owner' | 'signal'> & {
  db: ReturnType<typeof listClient>
  verify: (signal: AbortSignal) => Promise<void>
}
const Session = createContext<ListSession | null>(null)

export function useListSession() {
  const current = useContext(Session)
  if (!current) throw Error('Mailing lists require a verified session')
  return current
}

function ListCache({ children }: { children: ReactNode }) {
  const account = usePrivateAccount()
  const value = useMemo(() => ({
    owner: account.owner, signal: account.signal, db: listClient(account),
    verify: async (pending: AbortSignal) => { await account.token(pending) },
  }), [account])
  const config = useMemo(() => ({ provider: () => new Map(), shouldRetryOnError: false }), [])
  return (
    <Session.Provider value={value}>
      <SWRConfig value={config}>{children}</SWRConfig>
    </Session.Provider>
  )
}

export function PrivateListSession({ children }: { children: ReactNode }) {
  return (
    <PrivateAccount closedTitle="Your mailing lists are closed">
      <ListCache>{children}</ListCache>
    </PrivateAccount>
  )
}
