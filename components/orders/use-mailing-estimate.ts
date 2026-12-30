'use client'

import { useEffect, useMemo, useState } from 'react'
import type { OrderState } from '@/types/orders'
import { checkedEstimate, estimateInputs, type EstimateRequest } from '@/lib/orders/mailing-estimate'
import type { useDraftSession } from './private-draft-session'

type Session = ReturnType<typeof useDraftSession>
const unavailable = 'We could not verify this estimate. Check the mailing options and retry.'

// Keep the estimate outside the saved draft and the server proof quote.
// Selecting a campaign tab unmounts the mailing form, but not this provider.
export function useMailingEstimate(state: OrderState, session: Session, senderReady: boolean) {
  const [attempt, setAttempt] = useState(0)
  const current = senderReady && state.step === 4 && state.isDraft ? estimateInputs(state) : undefined
  const body = current?.input && JSON.stringify(current.input)
  const options = state.campaignSettings?.mailingOptions ?? state.mailingOptions
  const design = state.designAndContent?.design ?? state.design
  const sender = state.designAndContent?.contactCard ?? state.contactCard
  const { orderId, addressValidation, accuzipValidation } = state
  // Identity must change during render, before the effect cleanup. A replacement
  // list or design can have exactly the same quantity, size and option values.
  const key = useMemo(() => body
    ? { body, session, attempt, orderId, addressValidation, accuzipValidation, options, design, sender }
    : undefined, [body, session, attempt, orderId, addressValidation, accuzipValidation, options, design, sender])
  const [answer, setAnswer] = useState<{
    key: NonNullable<typeof key>
    price?: ReturnType<typeof checkedEstimate>
    error?: string
  }>()

  useEffect(() => {
    setAnswer(undefined)
    if (!key || key.session.signal.aborted) return
    const controller = new AbortController()
    const active = () => !controller.signal.aborted && !key.session.signal.aborted
    const timeout = window.setTimeout(() => {
      if (!active()) return
      controller.abort()
      setAnswer({ key, error: 'The price check timed out. Retry to get a new estimate.' })
    }, 20000)
    async function check(requestKey: NonNullable<typeof key>) {
      try {
        const request: EstimateRequest = { ...JSON.parse(requestKey.body), requestId: crypto.randomUUID() }
        const response = await requestKey.session.request('/api/orders/calculate-pricing', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(request), signal: controller.signal,
        })
        if (!active()) return
        if (response.status === 409) {
          setAnswer({ key: requestKey, error: 'This printing combination is unavailable. Keep your draft or change your selection.' })
          return
        }
        if (response.status !== 200) throw Error('No current estimate')
        const price = checkedEstimate(await response.json(), request)
        if (!price) throw Error('Invalid estimate')
        if (active()) setAnswer({ key: requestKey, price })
      } catch {
        if (active()) setAnswer({ key: requestKey, error: unavailable })
      } finally {
        window.clearTimeout(timeout)
      }
    }
    void check(key)
    return () => { window.clearTimeout(timeout); controller.abort() }
  }, [key])

  const result = key && answer?.key === key && !session.signal.aborted ? answer : undefined
  return {
    price: result?.price,
    ready: Boolean(result?.price && current?.addressReady),
    pending: Boolean(key && !result && !session.signal.aborted),
    error: current?.issue ?? result?.error,
    retry: result?.error ? () => setAttempt(value => value + 1) : undefined,
  }
}
