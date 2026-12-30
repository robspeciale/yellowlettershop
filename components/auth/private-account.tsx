'use client'

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { useRouter } from 'next/navigation'
import { onReviewEnd } from '@/lib/reconciliation/access-signal'
import { createClient } from '@/utils/supabase/client'

type Account = {
  owner: string
  signal: AbortSignal
  token: (pending?: AbortSignal) => Promise<string>
  end: () => void
}

const Session = createContext<Account | null>(null)

export function usePrivateAccount() {
  const session = useContext(Session)
  if (!session) throw Error('A verified account is required')
  return session
}

// A change of login permanently closes this view, including portals and any
// requests that could otherwise finish after another person signs in.
export function PrivateAccount({ children, closedTitle }: { children: ReactNode; closedTitle: string }) {
  const router = useRouter()
  const [session, setSession] = useState<Account | null>()
  useEffect(() => {
    const { auth } = createClient()
    const controller = new AbortController()
    const { signal } = controller
    let owner: string | undefined
    let verification = 0
    let concealed = false

    // Dialogs can render outside this React tree. Conceal both
    // surfaces until a returning tab verifies any auth event it missed.
    function conceal() {
      if (concealed || document.body.classList.contains('!invisible')) return
      document.body.classList.add('!invisible')
      concealed = true
    }
    function reveal() {
      if (concealed) document.body.classList.remove('!invisible')
      concealed = false
    }

    function end() {
      if (signal.aborted) return
      controller.abort()
      flushSync(() => setSession(null))
      reveal()
    }

    async function token(pending = signal) {
      signal.throwIfAborted()
      pending.throwIfAborted()
      try {
        const { data, error } = await auth.getSession()
        signal.throwIfAborted()
        pending.throwIfAborted()
        if (error || !data.session?.access_token || data.session.user.id !== owner) {
          throw Error('Session changed')
        }
        return data.session.access_token
      } catch {
        pending.throwIfAborted()
        end()
        throw Error('Session changed')
      }
    }

    async function verify() {
      if (signal.aborted) return
      const check = ++verification
      try {
        const { data, error } = await auth.getUser()
        if (signal.aborted || check !== verification) return
        if (error || !data.user) {
          if (!owner) {
            const path = window.location.pathname + window.location.search
            router.replace('/?auth=login&redirectedFrom=' + encodeURIComponent(path))
          }
          return end()
        }
        if (owner && data.user.id !== owner) return end()
        owner = data.user.id
        setSession(current => current ?? { owner: data.user.id, signal, token, end })
        reveal()
      } catch {
        if (check === verification) end()
      }
    }

    const removeEndListener = onReviewEnd(end)
    const { data: { subscription } } = auth.onAuthStateChange((event, next) => {
      if (signal.aborted) return
      if (event === 'INITIAL_SESSION' && (!next || owner)) return
      if (event === 'SIGNED_OUT' || !next || (owner && owner !== next.user.id)) return end()
      owner = next.user.id
    })
    const visible = () => {
      if (signal.aborted || document.hidden) return
      conceal()
      void verify()
    }
    // Do not discard unsaved work on a normal tab switch. On navigation,
    // remove the private tree before the browser can freeze it for history.
    const restore = (event: PageTransitionEvent) => { if (event.persisted) end() }
    window.addEventListener('pagehide', end)
    window.addEventListener('pageshow', restore)
    window.addEventListener('focus', visible)
    document.addEventListener('visibilitychange', visible)
    void verify()
    return () => {
      controller.abort()
      reveal()
      subscription.unsubscribe()
      removeEndListener()
      window.removeEventListener('pagehide', end)
      window.removeEventListener('pageshow', restore)
      window.removeEventListener('focus', visible)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [router])

  if (session === undefined) return <p role="status">Checking your session…</p>
  if (!session || session.signal.aborted) return (
    <main className="mx-auto max-w-lg space-y-4 px-6 py-12">
      <h1 className="text-xl font-semibold">{closedTitle}</h1>
      <p role="status">Reload the page to check your access and reopen your saved work.</p>
      <button className="underline" onClick={() => window.location.reload()}>Reload page</button>
    </main>
  )
  return <Session.Provider value={session}>{children}</Session.Provider>
}
