"use client"

import React, { useState, useEffect, useCallback, useRef } from 'react'
import { OrderStepProps, PaymentData } from '@/types/orders'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { AlertCircle, Lock, RefreshCw, Receipt } from 'lucide-react'
import { useOrderWorkflow } from '../OrderProvider'
import { useToast } from '@/components/ui/use-toast'
import { useRouter } from 'next/navigation'
import { PaymentSecurityInfo } from './payment/PaymentSecurityInfo'
import { PaymentMethodList, type PaymentMethod } from './payment/PaymentMethodList'
import { useDraftSession } from '../private-draft-session'
import { canApprove } from '@/lib/orders/wizard-state'
import { readDraft } from '@/lib/orders/submission'
import { AddPaymentMethodDialog, paymentClient } from './payment/AddPaymentMethodDialog'
import { ConfirmActionDialog } from '../confirm-action-dialog'

export function PaymentStep({ orderState }: OrderStepProps) {
  const { updateOrderState, submitOrder, senders, paymentLocked, preparePayment,
    lockPayment, cancelPreparation, currentVisit } = useOrderWorkflow()
  const session = useDraftSession()
  const busy = useRef(false)
  const active = useRef(true)
  const latest = useRef(0)
  const approved = canApprove(orderState) && orderState.approval?.approvedBy === session.owner
  const available = senders.ready && approved && !paymentLocked
  useEffect(() => {
    active.current = true
    return () => { active.current = false }
  }, [])
  const { toast } = useToast()
  const router = useRouter()
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([])
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<string | null>(null)
  const [isProcessingPayment, setIsProcessingPayment] = useState(false)
  const [submissionError, setSubmissionError] = useState<string | null>(null)
  const [isLoadingPaymentMethods, setIsLoadingPaymentMethods] = useState(true)
  const [checkingSubmission, setCheckingSubmission] = useState(false)
  const reading = useRef(false)
  const pricingData = orderState.pricing
  const [isAddCardOpen, setIsAddCardOpen] = useState(false)
  const [isConfirmOpen, setIsConfirmOpen] = useState(false)

  const [methodIssue, setMethodIssue] = useState(false)
  const pendingCard = useRef<string | null>(null)
  const loadPaymentMethods = useCallback(async () => {
    const version = ++latest.current
    const current = () => active.current && version === latest.current && !session.signal.aborted
    try {
      const response = await session.request('/api/payments/methods')
      if (!response.ok) throw Error('Failed to load payment methods')
      const methods: PaymentMethod[] = await response.json()
      if (!current()) return
      await session.verifyOwner()
      if (!current()) return
      if (!Array.isArray(methods)) throw Error('Invalid payment method list')
      const added = pendingCard.current
      if (added && methods.filter(m => m.id === added).length !== 1) throw Error('Check saved cards')
      pendingCard.current = null
      setMethodIssue(false)
      setPaymentMethods(methods)
      setSelectedPaymentMethod(added ?? methods.find(m => m.isDefault)?.id ?? null)
      if (added) toast({ title: 'Card saved', description: 'You can now select this card for your order.' })
    } catch {
      if (!current()) return
      setPaymentMethods([])
      setSelectedPaymentMethod(null)
      setMethodIssue(true)
      toast({ title: 'Check your saved cards', variant: 'destructive' })
    } finally {
      if (current()) setIsLoadingPaymentMethods(false)
    }
  }, [toast, session])

  useEffect(() => {
    if (available && isLoadingPaymentMethods) void loadPaymentMethods()
  }, [available, isLoadingPaymentMethods, loadPaymentMethods])

  const refreshCards = (added?: string) => {
    if (!currentVisit() || session.signal.aborted || !active.current) return
    if (added) pendingCard.current = added
    setPaymentMethods([])
    setSelectedPaymentMethod(null)
    setMethodIssue(false)
    setIsLoadingPaymentMethods(true)
  }

  const handlePaymentMethodSelect = (methodId: string) => {
    setSelectedPaymentMethod(methodId)
  }

  const authorizePayment = async () => {
    if (paymentLocked || busy.current || session.signal.aborted || !active.current) return
    if (!senders.verified() || !approved || !canApprove(orderState)) {
      toast({ title: 'Review the current sender, proof and price again.', variant: 'destructive' })
      return
    }
    if (!selectedPaymentMethod || !pricingData?.quoteRevision || isProcessingPayment) {
      toast({
        title: "Payment method required",
        description: "Please select a payment method.",
        variant: "destructive"
      })
      return
    }

    if (!preparePayment()) return
    busy.current = true
    setIsProcessingPayment(true)
    const ensureCurrent = () => {
      if (!currentVisit() || session.signal.aborted || !active.current || !senders.verified() || !canApprove(orderState)) {
        throw Error('Check your order before continuing.')
      }
    }
    let awaitingConfirmation = false

    try {
      // A payment attempt begins only after explicit confirmation of the displayed total.
      const setup = await session.request('/api/payments/intent', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ orderState })
      })
      const intent = await setup.json()
      await session.verifyOwner()
      ensureCurrent()
      if (!setup.ok || typeof intent.paymentIntentId !== 'string' || !/^pi_[a-zA-Z0-9]+$/.test(intent.paymentIntentId)) {
        throw Error('Review the current order and price before placing a hold.')
      }
      if (intent.pricing?.quoteRevision !== pricingData.quoteRevision || intent.amount !== pricingData.totalPrice) {
        throw new Error('The order changed. Return to review before payment.')
      }
      const paymentIntentId = intent.paymentIntentId
      if (!lockPayment(paymentIntentId)) throw Error('Review the current order before placing a hold.')
      awaitingConfirmation = true
      const response = await session.request('/api/payments/authorize', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paymentIntentId, paymentMethodId: selectedPaymentMethod, orderState })
      })
      const result = await response.json()
      await session.verifyOwner()
      ensureCurrent()
      if (!response.ok || (result.status === 'succeeded' && result.paymentIntentId !== paymentIntentId)) {
        throw Error('Check the original payment authorization before retrying.')
      }
      if (result.status === 'requires_action') {
        if (typeof result.clientSecret !== 'string' || !result.clientSecret.startsWith(paymentIntentId + '_secret_')) {
          throw Error('Check the original payment authorization before retrying.')
        }
        const stripe = await paymentClient()
        await session.verifyOwner()
        ensureCurrent()
        if (!stripe) throw new Error('Card authentication is unavailable.')
        const completed = await stripe.handleNextAction({ clientSecret: result.clientSecret })
        await session.verifyOwner()
        ensureCurrent()
        const confirmedCard = completed.paymentIntent?.payment_method
        const cardId = typeof confirmedCard === 'string' ? confirmedCard : confirmedCard?.id
        if (completed.error || completed.paymentIntent?.status !== 'requires_capture' ||
            completed.paymentIntent.id !== paymentIntentId || cardId !== selectedPaymentMethod) {
          throw new Error('Card authentication was not completed.')
        }
      }
      if (result.status === 'succeeded' || result.status === 'requires_action') {
        const authorizedPayment: PaymentData = {
          paymentIntentId, status: 'authorized', paymentMethodId: selectedPaymentMethod,
          amount: intent.amount, currency: 'usd', authorizedAt: new Date()
        }
        updateOrderState({ payment: authorizedPayment })

        // Submit the complete order. Pass the authorized payment explicitly so
        // submitOrder validates fresh state, not the pre-update React snapshot.
        const submitResult = await submitOrder({ payment: authorizedPayment })
        
        if (!currentVisit() || session.signal.aborted || !active.current) return
        if (submitResult.success && submitResult.orderId) {
          router.replace('/orders/' + submitResult.orderId)
        } else {
          setSubmissionError(submitResult.error || 'We could not confirm submission.')
        }
      } else {
        throw new Error('Payment authorization failed')
      }

    } catch {
      if (!currentVisit() || session.signal.aborted || !active.current) return
      if (!awaitingConfirmation) cancelPreparation()
      if (awaitingConfirmation) setSubmissionError('We could not confirm the original authorization.')
      else toast({ title: 'Check your saved order', description: 'Review the current sender, proof and price again.',
        variant: 'destructive' })
    } finally {
      busy.current = false
      if (active.current && !session.signal.aborted) setIsProcessingPayment(false)
    }
  }

  const addNewPaymentMethod = () => {
    setIsAddCardOpen(true)
  }

  async function checkSubmission() {
    if (!currentVisit() || reading.current || !paymentLocked || !orderState.orderId || session.signal.aborted) return
    reading.current = true
    setCheckingSubmission(true)
    try {
      const draft = await readDraft(orderState.orderId, session.request)
      await session.verifyOwner()
      if (!currentVisit() || session.signal.aborted || !active.current) return
      if ('submittedOrderId' in draft) {
        router.replace('/orders/' + draft.submittedOrderId)
        return
      }
      setSubmissionError('We could not confirm an order for the original authorization.')
    } catch {
      if (active.current && !session.signal.aborted) setSubmissionError('The order lookup is unavailable. Try checking again.')
    } finally {
      reading.current = false
      if (active.current && !session.signal.aborted) setCheckingSubmission(false)
    }
  }

  if (paymentLocked && !orderState.isDraft) {
    // A same-page visit may have hidden checkout before the receipt arrived.
    // Keep a deliberate way back to the confirmed order if navigation was interrupted.
    return <div className="space-y-3">
      <p role="status">Your order was submitted.</p>
      <Button onClick={() => {
        if (currentVisit() && active.current && !session.signal.aborted && orderState.orderId) {
          router.replace('/orders/' + encodeURIComponent(orderState.orderId))
        }
      }}>Open submitted order</Button>
    </div>
  }
  if (paymentLocked && isProcessingPayment) {
    return <p role="status">Checking your authorization and order…</p>
  }
  if (paymentLocked || submissionError) {
    return (
      <Alert role="alert">
        <AlertCircle className="h-4 w-4" />
        <AlertDescription className="space-y-3">
          <p>{submissionError ?? 'We could not confirm the original authorization.'}</p>
          <p>Your card may have a hold. If the order is missing, contact support before placing another order.</p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={checkingSubmission} onClick={checkSubmission}>
              {checkingSubmission ? 'Checking…' : 'Check submission'}
            </Button>
            <Button variant="outline" onClick={() => router.push('/dashboard/orders')}>Check my orders</Button>
          </div>
        </AlertDescription>
      </Alert>
    )
  }

  const canProceed = () => {
    return available && selectedPaymentMethod && paymentMethods.some(m => m.id === selectedPaymentMethod) && pricingData?.quoteRevision && pricingData.quoteRevision === orderState.approval?.quoteRevision
  }

  const authorizeAmount = pricingData?.totalPrice ?? orderState.pricing?.totalPrice ?? 0
  const formatAuthorizeAmount = authorizeAmount.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
  })
  const selectedCard = paymentMethods.find((m) => m.id === selectedPaymentMethod)
  const selectedCardLabel = selectedCard
    ? `${selectedCard.brand.toUpperCase()} ····${selectedCard.last4}`
    : 'your card'

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="text-center">
        <h2 className="text-3xl font-bold text-gray-900 mb-2">Secure Payment</h2>
        <p className="text-gray-600">
          Complete your order with secure payment processing
        </p>
      </div>

      {/* Order Total Summary */}
      {orderState.pricing && (
        <Card className="bg-blue-50 border-blue-200">
          <CardHeader>
            <CardTitle className="flex items-center space-x-2 text-blue-800">
              <Receipt className="h-5 w-5" />
              <span>Order Total</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex justify-between items-center">
              <div>
                <div className="text-3xl font-bold text-blue-900">
                  ${orderState.pricing.totalPrice.toFixed(2)}
                </div>
                <div className="text-sm text-blue-700">
                  {pricingData?.recordCount ?? 0} mail {pricingData?.recordCount === 1 ? 'piece' : 'pieces'} •{' '}
                  {orderState.mailingOptions?.serviceLevel?.replace('_', ' ')}
                </div>
              </div>
              
              <Badge variant="secondary" className="bg-blue-100 text-blue-800">
                Ready to Pay
              </Badge>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Payment Methods */}
      {methodIssue ? (
        <Alert role="alert" variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>
            We couldn’t confirm your saved cards. Check again before adding another card.
            <Button variant="outline" onClick={() => refreshCards()}>Check saved cards</Button>
          </AlertDescription>
        </Alert>
      ) : <PaymentMethodList
        methods={paymentMethods}
        selectedId={selectedPaymentMethod}
        isLoading={isLoadingPaymentMethods}
        onSelect={handlePaymentMethodSelect}
        onAddNew={addNewPaymentMethod}
      />}

      {approved && senders.matches && isAddCardOpen && <AddPaymentMethodDialog
        open={isAddCardOpen}
        onOpenChange={setIsAddCardOpen}
        onAdded={refreshCards}
        canSave={() => senders.verified() && canApprove(orderState)}
      />}

      {/* A hold, not a charge — this dialog exists to set that expectation, so
          the pending amount on the customer's statement isn't a surprise. */}
      {approved && senders.matches && isConfirmOpen && <ConfirmActionDialog
        open={isConfirmOpen}
        onOpenChange={setIsConfirmOpen}
        title="Place a hold and submit your order?"
        amount={authorizeAmount}
        amountCaption={`Temporary hold on ${selectedCardLabel}`}
        description="We reserve this amount on your card now and prepare your proof. You are only charged after you review and approve that proof."
        consequences={[
          'Your bank reserves the amount shown until the hold ends or you approve the final proof.',
          'We generate your proof and email you when it is ready.',
          'Nothing is printed or mailed until you approve it.',
        ]}
        confirmLabel={`Authorize ${formatAuthorizeAmount} hold`}
        isPending={isProcessingPayment || !available}
        onConfirm={() => {
          if (!senders.verified() || !canApprove(orderState)) return
          setIsConfirmOpen(false)
          authorizePayment()
        }}
      />}

      {/* Security information + authorization explainer */}
      <PaymentSecurityInfo />

      {/* Error States */}
      {(!approved || !pricingData?.quoteRevision) && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>
            Return to review to confirm the proof and price.
          </AlertDescription>
        </Alert>
      )}

      {!methodIssue && paymentMethods.length === 0 && !isLoadingPaymentMethods && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>
            Please add a payment method before proceeding with your order.
          </AlertDescription>
        </Alert>
      )}

      {/* Final Payment Button */}
      <Card className="bg-gray-50">
        <CardContent className="text-center py-8">
          <div className="space-y-4">
            <div>
              <h3 className="text-lg font-medium text-gray-900 mb-2">Ready to Complete Order</h3>
              <p className="text-gray-600">
                Click below to authorize payment and submit your order for processing
              </p>
            </div>
            
            <Button
              size="lg"
              onClick={() => setIsConfirmOpen(true)}
              disabled={!canProceed() || isProcessingPayment}
              className="flex items-center space-x-2"
            >
              {isProcessingPayment ? (
                <>
                  <RefreshCw className="h-5 w-5 animate-spin" />
                  <span>Processing...</span>
                </>
              ) : (
                <>
                  <Lock className="h-5 w-5" />
                  <span>Authorize Payment & Submit Order</span>
                </>
              )}
            </Button>
            
            {orderState.pricing && (
              <p className="text-sm text-gray-500">
                Authorizing ${orderState.pricing.totalPrice.toFixed(2)} • 
                Card will not be charged until proof approval
              </p>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
