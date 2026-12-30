'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { OrderState } from '@/types/orders'
import { orderSender, readSenderCards, sameSender, selectedSender } from '@/lib/orders/sender-selection'
import type { useDraftSession } from './private-draft-session'

type Session = ReturnType<typeof useDraftSession>
type Result = ReturnType<typeof readSenderCards>
type Check = { context: object; sequence: number; result?: Result }

// The contact tab unmounts while the customer edits the design, changes
// options or reviews a PDF. Keep verification with the order for all steps.
export function useOrderSenders(state: OrderState, session: Session, opened: number) {
  const active = state.step >= 3 && state.isDraft
  const context = useMemo(() => active ? { session, opened } : undefined, [active, session, opened])
  const [answer, setAnswer] = useState<Check>()
  const [sequence, setSequence] = useState(0)
  const [lastFailure, setLastFailure] = useState(-1)
  const latest = useRef(0)
  const refresh = useCallback(() => setSequence(++latest.current), [])
  const selection = orderSender(state)
  const chosen = state.designAndContent?.contactCard ?? state.contactCard
  const [rejected, setRejected] = useState<typeof chosen>()

  useEffect(() => {
    if (!context) return
    const visible = () => { if (!document.hidden) refresh() }
    window.addEventListener('focus', visible)
    document.addEventListener('visibilitychange', visible)
    return () => {
      window.removeEventListener('focus', visible)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [context, refresh])

  useEffect(() => {
    if (!context) {
      setAnswer(undefined)
      return
    }
    const controller = new AbortController()
    const { signal } = controller
    const valid = () => !signal.aborted && !session.signal.aborted && latest.current === sequence
    const failed = () => {
      if (!valid()) return
      setLastFailure(sequence)
      setAnswer({ context, sequence })
    }
    const timeout = window.setTimeout(() => {
      failed()
      controller.abort()
    }, 20000)
    async function load(key: object) {
      try {
        const response = await session.request('/api/contact-cards', { signal })
        if (!response.ok) throw Error('Senders unavailable')
        const result = readSenderCards(session.owner, await response.json())
        if (valid()) setAnswer({ context: key, sequence, result })
      } catch {
        failed()
      } finally {
        window.clearTimeout(timeout)
      }
    }
    void load(context)
    return () => {
      controller.abort()
      window.clearTimeout(timeout)
    }
  }, [context, session, sequence])

  const current = context && answer?.context === context ? answer : undefined
  const pending = !!context && current?.sequence !== sequence
  const result = current?.result
  const error = !!context && !pending && !result
  const cards = result?.cards ?? []
  const matched = selection && cards.find(card => card.id === selection.contactCardId)
  const matchesSaved = !!matched && sameSender(selection, selectedSender({
    contactCardId: matched.id, contactCardData: matched,
  }))
  // A confirmed change or deletion requires a new selection, even if the
  // original record reappears. A transient read failure can simply be retried.
  useEffect(() => {
    if (chosen && result && !pending && !matchesSaved) setRejected(chosen)
  }, [chosen, result, pending, matchesSaved])
  const matches = matchesSaved && chosen !== rejected
  const ready = !pending && matches
  // A card challenge can refocus the window. An earlier callback may continue
  // only after a successful recheck of this choice on the same draft, with
  // no intervening failure. A pending lookup always blocks further work.
  const choice = useMemo(() => ({ context, chosen, lastFailure }), [context, chosen, lastFailure])
  const confirmed = useRef<{ choice: typeof choice; sequence: number } | undefined>(undefined)
  useEffect(() => {
    confirmed.current = ready ? { choice, sequence } : undefined
    return () => { confirmed.current = undefined }
  }, [ready, choice, sequence])
  const verified = useCallback(() => {
    if (!ready || session.signal.aborted) return false
    if (sequence === latest.current) return true
    const current = confirmed.current
    return current?.choice === choice && current.sequence === latest.current
  }, [ready, sequence, session, choice])
  const message = pending ? 'Checking the saved sender…'
    : error ? 'We could not check your sender. Try again before continuing.'
    : chosen && !matches ? 'Your sender changed or is unavailable. Choose the current sender and review the return address again.'
    : !chosen ? 'Choose a sender to continue.' : ''
  return { ready, matches, verified, pending, error, message, cards, incomplete: result?.incomplete ?? 0, refresh }
}
