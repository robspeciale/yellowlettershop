'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { z } from 'zod'
import { textWarning } from '@/components/designer/text-review'
import { artworkMessage } from '@/lib/assets/artwork-limits'
import { previewLifetimeMs } from '@/lib/orders/preview-retention'
import { canApprove, hasValidation } from '@/lib/orders/wizard-state'
import type { OrderState } from '@/types/orders'
import type { DisplayedSample } from './order-proof'
import { useOrderWorkflow } from './OrderProvider'
import { useDraftSession } from './private-draft-session'

const sample = z.object({
  proofId: z.string().uuid(),
  proofUrl: z.string(),
  generatedAt: z.string().datetime({ offset: true }),
  pricing: z.object({
    quoteRevision: z.string().min(1), recordCount: z.number().int().positive(),
    basePrice: z.number().finite(), totalPrice: z.number().finite(), pricePerPiece: z.number().finite(),
    postageCharges: z.number().finite(), shippingCharges: z.number().finite(), taxAmount: z.number().finite(),
    addOnServices: z.array(z.object({
      id: z.string(), name: z.string(), description: z.string(), unitPrice: z.number(),
      quantity: z.number(), totalPrice: z.number(),
    })),
  }),
})

const receipt = z.object({
  approvalId: z.string().uuid(), approvedAt: z.string().datetime({ offset: true }),
})
const expired = 'This preview expired. Get a new preview and review every page again.'
const changed = 'We could not confirm the latest saved draft. Save any changes and retry.'
const unavailable = 'We could not load this preview. Retry to get a new copy from your latest saved draft.'

export function useCheckoutPreview(state: OrderState) {
  const { updateOrderState, loadDraft, waitForPreviewSave, verifyReviewDraft,
    acceptPreviewId, senders } = useOrderWorkflow()
  const session = useDraftSession()
  const [error, setError] = useState('')
  const [reviewed, setReviewed] = useState<DisplayedSample>()
  const [checking, setChecking] = useState(false)
  const active = useRef<AbortController | null>(null)
  const verification = useRef(0)

  // Keep only the inputs used by trusted checkout. Saves, price updates and
  // checkbox changes must not regenerate a proof. A fresh draft load must.
  const { orderId, dataAndMapping, listData, columnMapping, designAndContent, design, contactCard,
    addressValidation, accuzipValidation, validationJobId, validationReview, mailingOptions, campaignSettings, campaignOptions } = state
  const inputs = useMemo(() => ({ orderId, dataAndMapping, listData, columnMapping, designAndContent,
    design, contactCard, addressValidation, accuzipValidation, validationJobId, validationReview, mailingOptions, campaignSettings, campaignOptions }),
  [orderId, dataAndMapping, listData, columnMapping, designAndContent, design, contactCard,
    addressValidation, accuzipValidation, validationJobId, validationReview, mailingOptions, campaignSettings, campaignOptions])

  const [sampleFile, setSampleFile] = useState<{ url: string; inputs: typeof inputs }>()
  const currentFile = sampleFile?.inputs === inputs ? sampleFile : undefined
  // Unmount the viewer in the same render as a rejected save. It must not refetch.
  const url = state.pricing?.previewId ? currentFile?.url : undefined

  const clear = useCallback((message = '') => {
    active.current?.abort()
    setError(message)
    setSampleFile(undefined)
    setChecking(false)
    setReviewed(undefined)
    updateOrderState({ pricing: undefined, approval: undefined })
  }, [updateOrderState])

  useEffect(() => {
    clear()
    const controller = new AbortController()
    active.current = controller
    const { signal } = controller
    async function generate() {
      await waitForPreviewSave(signal)
      if (!hasValidation(inputs)) throw Error('Check the current mailing.')
      const started = Date.now()
      const response = await session.request('/api/orders/proof', {
        method: 'POST', signal, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderState: inputs }),
      })
      if (response.status === 400) {
        const reason = await response.json().catch(() => null)
        if (signal.aborted || session.signal.aborted) return
        if (reason?.error === artworkMessage) return clear(artworkMessage)
        const repair = textWarning(reason?.error)
        if (repair) return clear(repair)
      }
      if (!response.ok) throw Error('Generation unavailable')
      const result = sample.parse(await response.json())
      await session.verifyOwner()
      if (signal.aborted || session.signal.aborted) return
      const { proofId, proofUrl } = result
      if (proofUrl !== '/api/orders/proof?id=' + proofId || !acceptPreviewId(proofId)) {
        throw Error('Invalid or reused preview')
      }
      const end = Math.min(started, Date.parse(result.generatedAt)) + previewLifetimeMs
      if (!Number.isFinite(end) || Date.now() >= end || !hasValidation(inputs)) return clear(expired)
      setSampleFile({ url: proofUrl, inputs })
      updateOrderState({ pricing: { ...result.pricing, previewId: proofId, previewExpiresAt: end } })
    }
    void generate().catch(() => {
      if (!signal.aborted && !session.signal.aborted) clear(unavailable)
    })
    return () => active.current?.abort()
  }, [acceptPreviewId, clear, inputs, session, updateOrderState, waitForPreviewSave])

  const pricing = url ? state.pricing : undefined
  const end = pricing?.previewExpiresAt
  useEffect(() => {
    if (!end) {
      if (currentFile) clear('The draft may have changed. Retry to review the latest saved copy.')
      return
    }
    const check = () => { if (Date.now() >= end) clear(expired) }
    const timer = window.setTimeout(() => clear(expired), Math.max(0, end - Date.now()))
    window.addEventListener('focus', check)
    document.addEventListener('visibilitychange', check)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('focus', check)
      document.removeEventListener('visibilitychange', check)
    }
  }, [end, clear, currentFile])

  async function retry() {
    if (!orderId || !active.current?.signal.aborted) return
    clear()
    const controller = new AbortController()
    active.current = controller
    try {
      // The normal owner-scoped loader strips persisted approval and pricing.
      // Its new inputs trigger generation only if the draft is still reviewable.
      if (await loadDraft(orderId, controller.signal)) clear('Check your orders. This draft was already submitted.')
    } catch {
      if (!controller.signal.aborted && !session.signal.aborted) clear(changed)
    }
  }

  const confirmLatest = useCallback(async (prepare: (signal: AbortSignal) => Promise<() => void>) => {
    const signal = active.current?.signal
    if (!signal || signal.aborted || session.signal.aborted) return
    if (!end || Date.now() >= end || !hasValidation(inputs)) return clear(expired)
    const check = ++verification.current
    setChecking(true)
    try {
      await verifyReviewDraft(signal)
      if (signal.aborted || session.signal.aborted || check !== verification.current) return
      if (Date.now() >= end || !hasValidation(inputs)) return clear(expired)
      const success = await prepare(signal)
      if (signal.aborted || session.signal.aborted || check !== verification.current) return
      if (Date.now() >= end || !hasValidation(inputs)) return clear(expired)
      setChecking(false)
      success()
    } catch {
      if (!signal.aborted && !session.signal.aborted && check === verification.current) clear(changed)
    }
  }, [clear, end, inputs, session, verifyReviewDraft])

  const review = useMemo(() => ({
    beforeDisplay: verifyReviewDraft,
    onOpen() {
      verification.current++
      setChecking(false)
      setReviewed(undefined)
      updateOrderState({ approval: undefined })
    },
    onFailure() { clear(unavailable) },
    onReviewed(file: DisplayedSample) { void confirmLatest(async () => () => setReviewed(file)) },
  }), [clear, confirmLatest, updateOrderState, verifyReviewDraft])

  const enabled = Boolean(hasValidation(state) && senders.ready && reviewed && !checking && end && Date.now() < end)
  function approve(field: 'designLocked' | 'termsAccepted', value: boolean) {
    if (!enabled || !senders.verified() || !pricing || !end || !reviewed) return
    if (Date.now() >= end || !hasValidation(inputs)) return clear(expired)
    const approval = {
      designLocked: false, termsAccepted: false, ...state.approval,
      previewId: pricing.previewId, quoteRevision: pricing.quoteRevision,
      approvedBy: session.owner, [field]: value, approvalId: undefined, approvedAt: undefined,
    }
    if (approval.designLocked && approval.termsAccepted) {
      void confirmLatest(async signal => {
        if (!senders.verified() || !hasValidation(state)) throw Error('Check the sender and mailing before approving.')
        const response = await session.request('/api/orders/proof/approve', {
          method: 'POST', signal, headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orderId, previewId: pricing.previewId, quoteRevision: pricing.quoteRevision,
            totalPrice: pricing.totalPrice, ...reviewed, designLocked: true, termsAccepted: true }),
        })
        if (!response.ok) throw Error('Review not confirmed')
        const result = receipt.parse(await response.json())
        await session.verifyOwner()
        if (!senders.verified()) throw Error('Check the sender before continuing.')
        return () => updateOrderState({ approval: {
          ...approval, approvalId: result.approvalId, approvedAt: new Date(result.approvedAt),
        } })
      })
    } else updateOrderState({ approval })
  }

  return { pricing, url, error, retry, review, approve, enabled, checking,
    loading: !error && !url, approved: enabled && canApprove(state) }
}
