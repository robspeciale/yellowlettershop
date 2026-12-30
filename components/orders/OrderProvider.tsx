"use client"

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react'
import { canApprove, draftPayload, hasSavedArtwork, hasSavedSender, hasMappedRecipients, hasValidation, updateWizard } from '@/lib/orders/wizard-state'
import { captureDraft, DraftChanged, DraftWriter } from '@/lib/orders/draft-save'
import { readDraft, submitWithRecovery } from '@/lib/orders/submission'
import { OrderState, OrderWorkflowContextType, StepValidation, ORDER_STEPS, isStepRequired } from '@/types/orders'
import { useToast } from '@/components/ui/use-toast'
import { useDraftSession } from './private-draft-session'
import { useMailingEstimate } from './use-mailing-estimate'
import { wizardReceipt, pendingReceipt, validationInput } from '@/lib/orders/wizard-validation'
import { validationLifetime } from '@/lib/orders/validation-summary'
import { CheckInterrupted, reviewCheck } from './check-validation'
import { useOrderSenders } from './use-order-senders'

type Workflow = OrderWorkflowContextType & {
  estimate: ReturnType<typeof useMailingEstimate>
  senders: ReturnType<typeof useOrderSenders>
  acceptPreviewId: (id: string) => boolean
  watchIssues: (signal: AbortSignal) => void
  paymentLocked: boolean
  preparePayment: () => boolean
  cancelPreparation: () => void
  lockPayment: (intent: string) => boolean
  currentVisit: () => boolean
  saveBeforeSwitch: (signal: AbortSignal) => Promise<void>
  leaveDraft: (go: (id?: string) => void, designer?: boolean) => Promise<void>
  saveNotice: string
}
const OrderWorkflowContext = createContext<Workflow | undefined>(undefined)

interface OrderProviderProps {
  children: (orderState: OrderState) => React.ReactNode
  initialState?: Partial<OrderState>
  registerDraft?: (id: string) => boolean
  currentVisit?: () => boolean
}

const standalone = () => true

export function OrderProvider({ children, initialState, registerDraft, currentVisit = standalone }: OrderProviderProps) {
  const { toast } = useToast()
  const session = useDraftSession()
  
  // Initialize order state with defaults
  const [orderState, setOrderState] = useState<OrderState>(() => ({
    // Workflow progress
    step: 1,
    totalSteps: ORDER_STEPS.length,
    currentStepValid: false,
    
    // Core workflow data
    listData: {
      useMailingData: true
    },
    
    // Order metadata
    isDraft: true,
    entryPoint: 'dashboard_create_new',
    
    // Validation
    validationErrors: {},
    
    // Timestamps
    createdAt: new Date(),
    updatedAt: new Date(),
    
    // Override with any initial state
    ...initialState
  }))

  const draftRevision = useRef<string | undefined>(undefined)
  const draftId = useRef(initialState?.orderId)
  const dirty = useRef(false)
  const writer = useRef(new DraftWriter())
  const queued = useRef(0)
  const leaving = useRef(false)
  const [saveNotice, setSaveNotice] = useState('')
  const saveFailed = useRef(false)
  const submitting = useRef(false)
  // A sender lookup may hide or remount the payment form. The same draft
  // cannot request another hold while the original outcome is unknown.
  // Undefined is idle. Null reserves the first request before an intent ID
  // comes back. A string identifies the only permitted authorization.
  const paymentIntent = useRef<string | null | undefined>(undefined)
  const [paymentLocked, setPaymentLocked] = useState(false)
  const saveChain = useRef<Promise<string | undefined>>(Promise.resolve(undefined))
  // Review may remount during sender verification. Keep replay protection
  // on the signed-in order until the account or wizard closes.
  const issuedPreviews = useRef(new Set<string>())
  const acceptPreviewId = useCallback((id: string) => {
    if (session.signal.aborted || issuedPreviews.current.has(id)) return false
    issuedPreviews.current.add(id)
    return true
  }, [session])
  // An outstanding page can invalidate the summary. Block even a Continue
  // callback rendered before the request started. Closing the panel aborts it.
  const issues = useRef<AbortSignal | null>(null)
  const [checkingIssues, setCheckingIssues] = useState(false)
  const watchIssues = useCallback((signal: AbortSignal) => {
    issues.current = signal
    setCheckingIssues(true)
    signal.addEventListener('abort', () => {
      if (issues.current !== signal) return
      issues.current = null
      setCheckingIssues(false)
    }, { once: true })
  }, [])

  const [opened, setOpened] = useState(0)
  const senders = useOrderSenders(orderState, session, opened)
  const { verified: senderVerified } = senders
  const estimate = useMailingEstimate(orderState, session, senders.ready)

  const readyForPayment = useCallback(() =>
    !session.signal.aborted && currentVisit() && orderState.isDraft && orderState.step === 6 &&
    !!orderState.orderId && orderState.orderId === draftId.current && canApprove(orderState) &&
    orderState.approval?.approvedBy === session.owner && senderVerified() &&
    !dirty.current && !saveFailed.current && queued.current === 0,
  [orderState, senderVerified, session, currentVisit])
  const preparePayment = useCallback(() => {
    if (paymentIntent.current !== undefined || !readyForPayment()) return false
    paymentIntent.current = null
    setPaymentLocked(true)
    return true
  }, [readyForPayment])
  const cancelPreparation = useCallback(() => {
    if (paymentIntent.current !== null || !currentVisit() || session.signal.aborted) return
    paymentIntent.current = undefined
    setPaymentLocked(false)
  }, [session, currentVisit])
  const lockPayment = useCallback((intent: string) => {
    if (!intent || paymentIntent.current !== null || !readyForPayment()) return false
    paymentIntent.current = intent
    return true
  }, [readyForPayment])

  const updateOrderState = useCallback((updates: Partial<OrderState>) => {
    // Edits cannot also change steps. Only validated navigation may advance.
    if ('step' in updates) return
    if (Object.keys(updates).some(key => !['pricing', 'approval', 'payment'].includes(key))) dirty.current = true
    setOrderState(prev => updateWizard(prev, updates))
  }, [])

  // Expiry stops forward progress even while a tab sits idle. Keep the
  // editor open during edits and preserve the recovery screen after a hold.
  useEffect(() => {
    if (!orderState.isDraft || paymentLocked) return
    const job = orderState.validationReview ?? orderState.accuzipValidation ?? orderState.addressValidation
    if (!job) return
    const current = () => wizardReceipt(orderState) ?? pendingReceipt(orderState)
    const expire = () => {
      if (session.signal.aborted || paymentIntent.current !== undefined || current()) return
      setOrderState(prev => {
        if (prev !== orderState || paymentIntent.current !== undefined) return prev
        const next = updateWizard(prev, { addressValidation: undefined })
        return { ...next, step: prev.step >= 5 ? 2 : prev.step }
      })
    }
    const receipt = current()
    if (!receipt) { expire(); return }
    const until = Date.parse(receipt.validatedAt) + validationLifetime
    const timer = window.setTimeout(expire, Math.max(0, until - Date.now()))
    window.addEventListener('focus', expire)
    window.addEventListener('pageshow', expire)
    document.addEventListener('visibilitychange', expire)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('focus', expire)
      window.removeEventListener('pageshow', expire)
      document.removeEventListener('visibilitychange', expire)
    }
  }, [orderState, paymentLocked, session])

  // Validation function
  const validateCurrentStep = useCallback((stateOverride?: OrderState): StepValidation => {
    const state = stateOverride ?? orderState
    const currentStepConfig = ORDER_STEPS.find(s => s.id === state.step)
    if (!currentStepConfig) {
      return {
        isValid: false,
        errors: ['Invalid step'],
        warnings: [],
        canProceed: false,
        requiredFields: [],
        completedFields: []
      }
    }

    const errors: string[] = []
    const warnings: string[] = []
    const requiredFields: string[] = []
    const completedFields: string[] = []

    if (state.step >= 3 && !hasValidation(state)) {
      errors.push('Return to Address Validation to check the current recipients.')
    }
    if (state.step >= 3 && !senderVerified()) {
      errors.push(senders.message || 'Check your saved sender again.')
    }
    switch (currentStepConfig.key) {
      case 'data_and_mapping':
        if (!hasMappedRecipients(state)) {
          errors.push('Finish saving the list and map all required columns before continuing.')
        } else {
          completedFields.push('dataSource', 'columnMapping')
        }
        break

      case 'address_validation':
        if (issues.current || checkingIssues) {
          errors.push('Wait for the rejected addresses or close their details before continuing.')
        } else if (!hasValidation(state)) {
          errors.push('Address validation is required')
        } else {
          completedFields.push('accuzipValidation')
        }
        break

      case 'design_and_content':
        // Validate contact card selection
        if (!hasSavedSender(state) || !senders.ready) {
          errors.push('Please select a contact card')
        } else {
          completedFields.push('contactCard')
        }

        // Validate design selection
        if (!hasSavedArtwork(state)) {
          errors.push('Please create or select a design')
        } else {
          completedFields.push('design')
        }
        break

      case 'campaign_settings':
        if (state !== orderState || !estimate.ready) {
          errors.push(estimate.error ?? 'Complete the mailing options and wait for a current estimate.')
        } else {
          completedFields.push('mailingOptions')
        }

        const campaign = state.campaignSettings?.campaignOptions ?? state.campaignOptions
        if (!campaign || campaign.isSplitCampaign || campaign.isRepeating || campaign.scheduledStartDate) {
          errors.push('Confirm the single mailing in Campaign Setup.')
        } else {
          completedFields.push('campaignOptions')
        }
        break

      case 'review':
        requiredFields.push('approval')
        if (!canApprove(state)) {
          errors.push('Review the current quote and proof, then accept both items.')
        } else {
          completedFields.push('approval')
        }
        break

      case 'payment':
        requiredFields.push('payment')
        if (!state.payment) {
          errors.push('Payment authorization required')
        } else if (state.payment.status !== 'authorized') {
          errors.push('Payment must be authorized to complete order')
        } else {
          completedFields.push('payment')
        }
        break
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings,
      canProceed: errors.length === 0,
      requiredFields,
      completedFields
    }
  }, [orderState, estimate.ready, estimate.error, senderVerified, senders.message, senders.ready, checkingIssues])

  const nextRequired = ORDER_STEPS.find(s => s.id > orderState.step && isStepRequired(s.key, orderState))
  const goToStep = useCallback((step: number) => {
    if (paymentIntent.current !== undefined || session.signal.aborted || !Number.isInteger(step) || step < 1 || step === orderState.step) return
    if (step > orderState.step && (step !== nextRequired?.id || !validateCurrentStep().canProceed)) return
    // Advancing to payment must not create a new revision after approval.
    if (ORDER_STEPS[step - 1]?.key !== 'payment') dirty.current = true
    // An edit and Continue can be queued together. Only navigate from the
    // exact order we checked, even if the new selection looks identical.
    setOrderState(prev => prev === orderState
      ? updateWizard(prev, { step, currentStepValid: false,
        ...(step <= 4 ? { pricing: undefined, approval: undefined, payment: undefined } : {}) })
      : prev)
  }, [orderState, nextRequired, session, validateCurrentStep])

  const previousStep = useCallback(() => {
    const previous = [...ORDER_STEPS].reverse().find(s => s.id < orderState.step && isStepRequired(s.key, orderState))
    if (previous) goToStep(previous.id)
  }, [orderState, goToStep])

  const nextStep = useCallback(() => {
    const currentStepValidation = validateCurrentStep()

    if (!currentStepValidation.canProceed) {
      toast({
        title: "Cannot proceed",
        description: currentStepValidation.errors[0] ?? "Please complete all required fields before continuing.",
        variant: "destructive"
      })
      return
    }

    if (nextRequired) goToStep(nextRequired.id)
  }, [nextRequired, goToStep, toast, validateCurrentStep])

  // Capture edits at the click, but bind the ID and revision when this
  // operation reaches the front of the queue.
  const saveDraft = useCallback((automatic = false) => {
    if (paymentIntent.current !== undefined || session.signal.aborted || !orderState.isDraft ||
        (automatic && saveFailed.current)) return Promise.resolve(undefined)
    const retry = saveFailed.current
    const snapshot = captureDraft(orderState)
    if (ORDER_STEPS[orderState.step - 1]?.key === 'review' && orderState.pricing) {
      setOrderState(prev => updateWizard(prev, { pricing: undefined, approval: undefined }))
    }
    const remember = (id: string) => {
      // A reload during the very first write can check this exact UUID.
      // Never place names, customer rows or proof details in history.
      if (!registerDraft || window.location.pathname !== '/orders/new' || !registerDraft(id)) return
      const url = new URL(window.location.href)
      url.searchParams.set('draftId', id)
      window.history.replaceState(null, '', url)
    }
    const save = async () => {
      try {
        if (session.signal.aborted || submitting.current || (saveFailed.current && !retry)) return
        const target = { id: draftId.current, revision: draftRevision.current }
        // A first save triggered by switching drafts may have seen the next
        // URL. Link the original only after the customer returns to this visit.
        if (retry && writer.current.pendingCreation) remember(writer.current.pendingCreation)
        const { orderId, updatedAt } = await writer.current.save(session, target, snapshot, retry, remember)
        if (session.signal.aborted) return
        saveFailed.current = false
        draftRevision.current = updatedAt
        draftId.current = orderId
        if (!target.id) remember(orderId)
        const lastSaved = new Date(updatedAt)
        setOrderState(prev => prev.isDraft ? { ...prev, orderId, lastSaved } : prev)
        if (!automatic && queued.current === 1 && !dirty.current && currentVisit()) {
          toast({ title: 'Draft saved', description: 'Use this page link to resume your order.' })
        }
        return orderId
      } catch (error) {
        if (session.signal.aborted) return
        saveFailed.current = true
        setOrderState(prev => ORDER_STEPS[prev.step - 1]?.key === 'review'
          ? updateWizard(prev, { pricing: undefined, approval: undefined }) : prev)
        const message = error instanceof DraftChanged
          ? 'The saved draft changed. Open it in another tab to compare your edits.'
          : 'We could not confirm the save. Keep this tab open. Select Save draft to check again.'
        setSaveNotice(message)
        if (currentVisit()) toast({ title: 'Check your draft', description: message, variant: 'destructive' })
      } finally {
        queued.current--
        if (!session.signal.aborted && queued.current === 0 && !saveFailed.current) setSaveNotice('')
      }
    }
    dirty.current = false
    queued.current++
    setSaveNotice('Saving draft…')
    saveChain.current = saveChain.current.then(save)
    return saveChain.current
  }, [orderState, session, toast, registerDraft, currentVisit])

  useEffect(() => {
    if (!orderState.isDraft || !dirty.current || saveFailed.current || orderState.listData?.uploadedFile) return
    if (ORDER_STEPS[orderState.step - 1]?.key === 'review') {
      void saveDraft(true)
      return
    }
    const timeout = window.setTimeout(() => { if (dirty.current) void saveDraft(true) }, 1000)
    return () => window.clearTimeout(timeout)
  }, [orderState, saveDraft])

  const loadRequest = useRef(0)
  const loadDraft = useCallback(async (id: string, signal?: AbortSignal) => {
    if (paymentIntent.current !== undefined) throw Error('Check the current payment before reloading this order.')
    const request = ++loadRequest.current
    if (signal) {
      await saveChain.current
      signal.throwIfAborted()
      if (id !== draftId.current || dirty.current || saveFailed.current) throw Error('Save changes before retrying.')
    }
    const data = await readDraft(id, (url, options) => session.request(url, { ...options, signal }))
    signal?.throwIfAborted()
    await session.verifyOwner()
    signal?.throwIfAborted()
    if (session.signal.aborted || paymentIntent.current !== undefined || request !== loadRequest.current) return
    if ('submittedOrderId' in data) return data.submittedOrderId
    if (!ORDER_STEPS.some(step => step.id === data.orderState.step)) throw Error('Check the saved draft step.')
    let restored: OrderState = draftPayload(data.orderState)
    const receipt = wizardReceipt(restored)
    if (receipt) {
      try {
        const input = validationInput(restored)
        if (!input) throw new CheckInterrupted(409)
        await reviewCheck(session, input, receipt, signal ?? session.signal)
      } catch (failure) {
        // On a lost read leave the original saved job in place. A retry
        // reloads that job and cannot start another address check.
        if (!(failure instanceof CheckInterrupted) || ![400, 404, 409].includes(failure.status)) throw failure
        restored = updateWizard(restored, { addressValidation: undefined })
        restored.step = Math.min(restored.step, 2)
      }
      await session.verifyOwner()
      signal?.throwIfAborted()
      if (session.signal.aborted || paymentIntent.current !== undefined || request !== loadRequest.current) return
    }
    setOpened(count => count + 1)
    draftId.current = id
    draftRevision.current = data.updatedAt
    dirty.current = false
    saveFailed.current = false
    setOrderState({ ...restored, orderId: id, lastSaved: new Date(data.updatedAt) })
  }, [session])

  const waitForPreviewSave = useCallback(async (signal: AbortSignal) => {
    // The child's generation effect can start before the parent's review-step save.
    await Promise.resolve()
    const saves = saveChain.current
    await saves
    signal.throwIfAborted()
    if (saves !== saveChain.current || dirty.current || saveFailed.current) throw Error('Save the draft first.')
  }, [])

  const saveBeforeSwitch = useCallback(async (signal: AbortSignal) => {
    signal.throwIfAborted()
    // A route change may arrive in the one-second debounce interval.
    // Flush the visible snapshot once. Never retry a failed save implicitly.
    if (dirty.current && !saveFailed.current && !orderState.listData?.uploadedFile) {
      await saveDraft(true)
    }
    await waitForPreviewSave(signal)
  }, [saveDraft, orderState.listData?.uploadedFile, waitForPreviewSave])

  const leaveDraft = useCallback(async (go: (id?: string) => void, designer = false) => {
    if (leaving.current || paymentIntent.current !== undefined || session.signal.aborted || !currentVisit()) return
    leaving.current = true
    try {
      if (designer) {
        if (!await saveDraft()) return
        await waitForPreviewSave(session.signal)
      } else {
        await saveBeforeSwitch(session.signal)
      }
      if (!session.signal.aborted && currentVisit() && paymentIntent.current === undefined &&
          !dirty.current && !queued.current && !saveFailed.current) go(draftId.current)
    } catch {
      if (session.signal.aborted || !currentVisit() || saveFailed.current) return
      toast({ title: 'Complete this step first', description: 'Finish saving your changes before leaving this draft.' })
    } finally {
      leaving.current = false
    }
  }, [currentVisit, session, saveDraft, saveBeforeSwitch, waitForPreviewSave, toast])

  const verifyReviewDraft = useCallback(async (signal: AbortSignal) => {
    const saves = saveChain.current
    await saves
    signal.throwIfAborted()
    const id = draftId.current
    if (!id || !draftRevision.current || dirty.current || saveFailed.current) throw Error('Save this draft before review.')
    const data = await readDraft(id, (url, options) => session.request(url, { ...options, signal }))
    signal.throwIfAborted()
    await session.verifyOwner()
    signal.throwIfAborted()
    if (saves !== saveChain.current || 'submittedOrderId' in data || data.updatedAt !== draftRevision.current ||
        dirty.current || saveFailed.current || draftId.current !== id) {
      throw Error('The draft changed during review.')
    }
  }, [session])

  // Submit order function
  const submitOrder = useCallback(async (overrides?: Partial<OrderState>): Promise<{ success: boolean, orderId?: string, error?: string }> => {
    try {
      // The payment form supplies its fresh authorization before React commits
      // the update. It cannot use that exception to skip Review or change the order.
      if (orderState.step !== 6 || !orderState.isDraft || Object.keys(overrides ?? {}).some(key => key !== 'payment')) {
        return { success: false, error: 'Review the order before continuing to payment.' }
      }
      const effectiveState: OrderState = { ...orderState, ...overrides }

      if (!paymentIntent.current || effectiveState.payment?.paymentIntentId !== paymentIntent.current) {
        return { success: false, error: 'Check the original payment authorization.' }
      }

      // Final validation
      const finalValidation = validateCurrentStep(effectiveState)
      if (!finalValidation.isValid) {
        return {
          success: false,
          error: 'Order validation failed: ' + finalValidation.errors.join(', ')
        }
      }

      if (submitting.current) return { success: false, error: 'Already submitting this order.' }
      submitting.current = true
      await saveChain.current
      if (!currentVisit() || !senderVerified() || !canApprove(effectiveState) || dirty.current || saveFailed.current) {
        submitting.current = false
        return { success: false, error: 'Check the original authorization and order before continuing.' }
      }
      const orderId = await submitWithRecovery({
        ...effectiveState,
        orderId: draftId.current,
        isDraft: false
      }, session.request)
      await session.verifyOwner()
      session.signal.throwIfAborted()
      updateOrderState({ orderId, isDraft: false })
      return { success: true, orderId }
    } catch (error) {
      submitting.current = false
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error occurred'
      }
    }
  }, [orderState, session, updateOrderState, validateCurrentStep, senderVerified, currentVisit])

  // Context value
  const contextValue: Workflow = {
    orderState,
    estimate,
    senders,
    acceptPreviewId,
    watchIssues,
    paymentLocked,
    lockPayment,
    preparePayment,
    cancelPreparation,
    currentVisit,
    saveBeforeSwitch,
    saveNotice,
    leaveDraft,
    updateOrderState,
    goToStep,
    nextStep,
    previousStep,
    saveDraft,
    loadDraft,
    waitForPreviewSave,
    verifyReviewDraft,
    validateCurrentStep,
    submitOrder
  }

  return (
    <OrderWorkflowContext.Provider value={contextValue}>
      {children(orderState)}
    </OrderWorkflowContext.Provider>
  )
}

// Custom hook to use order workflow context
export function useOrderWorkflow() {
  const context = useContext(OrderWorkflowContext)
  if (context === undefined) {
    throw new Error('useOrderWorkflow must be used within an OrderProvider')
  }
  return context
}
