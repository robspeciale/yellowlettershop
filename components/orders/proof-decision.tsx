"use client"

import { useEffect, useState, type ReactNode } from 'react'
import { AlertCircle, Check, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { ConfirmActionDialog, formatUsd } from '@/components/orders/confirm-action-dialog'
import { orderRecoveryMessage, type OrderSummary } from '@/lib/orders/order-summary'
import { viewerHeader } from '@/lib/orders/history-page'
import { proofReview } from '@/lib/orders/proof-review'

interface ProofDecisionProps {
  order: OrderSummary
  account?: string | null
  proofReady: boolean
  retry: () => Promise<void>
  children?: ReactNode
}

type Action = 'approve' | 'reject' | 'reconcile'

function localTime(time: number) {
  return new Date(time).toLocaleString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
    hour: 'numeric', minute: '2-digit', second: '2-digit', timeZoneName: 'short',
  })
}

export function ProofDecision({ order, account, proofReady, retry, children }: ProofDecisionProps) {
  const [working, setWorking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState<Action | null>(null)
  const [, refreshTime] = useState(0)
  const review = proofReview(order)
  const { deadline, held, captured, canRelease, canReconcile } = review
  const pausedMailing = !!order.mailingReview
  const pausedPayment = !!order.paymentReview
  const releasing = order.paymentReview === 'release_pending'
  const approved = !pausedMailing && order.displayStatus === 'proof_approved'
  const ready = !pausedMailing && order.displayStatus === 'proof_ready'
  const canApprove = review.canApprove && (proofReady || approved)
  const amount = order.amountAuthorized ?? order.total

  useEffect(() => {
    if (!held || deadline === null) return
    let timer: ReturnType<typeof setTimeout>
    function checkTime(cutoff: number) {
      const remaining = cutoff - Date.now()
      if (remaining > 0) {
        timer = setTimeout(() => checkTime(cutoff), Math.min(remaining, 2_147_483_647))
      } else {
        setPending(previous => previous === 'approve' ? null : previous)
        refreshTime(Date.now())
      }
    }
    checkTime(deadline)
    return () => clearTimeout(timer)
  }, [deadline, held])

  if (!pausedPayment && !pausedMailing && !approved && !ready && !(order.displayStatus === 'submitted' && (held || captured))) return null

  async function submit(action: Action | 'retry' | 'restore') {
    setPending(null)
    // A tab can sleep through the deadline while the dialog is open.
    const current = proofReview(order)
    if (working || error || (pausedMailing && action !== 'reject' && action !== 'restore') ||
        (action === 'restore' && (!current.canRestore || !account)) ||
        (action === 'retry' && !current.canRetryProof) ||
        (action === 'approve' && (!current.canApprove || (!proofReady && !approved))) ||
        (action === 'reconcile' && !current.canReconcile) ||
        (action === 'reject' && !current.canRelease)) {
      setError('Refresh this order to check the payment before continuing.')
      return
    }
    setWorking(true)
    setError(null)
    try {
      const url = '/api/orders/' + order.id
      const session = account ? { [viewerHeader]:account } : undefined
      const request = { method:'POST',mode:'same-origin',cache:'no-store',redirect:'error' } as const
      if (action === 'restore' && account) {
        const response = await fetch(url, {
          ...request,headers:{ 'Content-Type':'application/json',[viewerHeader]:account },
          body:JSON.stringify({action:'restore_link'}),
        })
        if (!response.ok || response.headers.get(viewerHeader)!=='matched' || (await response.json()).linked!==true) {
          throw new Error('Check the original order with support.')
        }
      } else if (action === 'retry') {
        const response = await fetch(url + '/proof', { ...request,headers:session })
        if (!response.ok) throw new Error('Proof unavailable. Check the order or contact support.')
      } else {
        const response = await fetch(url + '/approve', {
          ...request,
          headers: { 'Content-Type': 'application/json', ...session },
          body: JSON.stringify(action === 'reject' ? { action } : { action, proofRevision: order.proofRevision }),
        })
        if (!response.ok) {
          setError('We could not confirm the status of this order. Check it before taking another action.')
          return
        }
      }
      await retry()
    } catch {
      setError('We could not confirm the result. Refresh this order before trying again.')
    } finally {
      setWorking(false)
    }
  }

  const paused = approved ? 'Payment is paused.' : 'Approval is paused.'
  const help = 'Contact support@yellowlettershop.com before placing another order.'
  let message: string
  if (review.canRestore) {
    message = 'Your order was saved. Restore its link to your original card hold. This will not charge your card or approve a proof.'
    if (pausedMailing) message += ' ' + orderRecoveryMessage(order)
  } else if (releasing) {
    message = 'We have your request to stop this order. Check the original hold to confirm its release.'
  } else if (pausedPayment) {
    message = (order.paymentReview === 'capture_interrupted'
      ? 'Your proof and payment records need review. Do not pay again. '
      : 'We could not verify the original payment. ') + help
    if (pausedMailing) message += ' ' + orderRecoveryMessage(order)
  } else if (pausedMailing) {
    message = orderRecoveryMessage(order)
  } else if (captured) {
    message = canReconcile ? 'We received your payment. Check it to update this order without another charge.'
      : 'This order already has a payment. ' + help
  } else if (!held || deadline === null) {
    message = paused + ' We could not verify the deadline. ' + help
  } else if (deadline <= Date.now()) {
    message = paused + ' The deadline passed on ' + localTime(deadline) + '. ' +
      (canReconcile ? 'Check your previous payment without another charge. ' : '') + help
  } else if (approved && !canApprove) {
    message = 'We saved your approval, but the payment needs review. ' + help
  } else {
    message = (approved ? 'Complete payment before ' : 'Approve your proof before ') +
      localTime(deadline) + '. This leaves four hours before your card hold expires.'
  }

  return (
    <>
      <Card className={ready ? 'mb-6 border-2 border-amber-300' : 'mb-6'}>
        <CardHeader>
          <CardTitle className="text-base">
            {review.canRestore ? 'Recover checkout' : releasing ? 'Hold release pending' :
              pausedPayment ? 'Payment needs review' : pausedMailing ? 'Mailing needs review' :
              captured ? 'Payment received' : approved ? 'Payment confirmation pending' : 'Review your proof'}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p role="status" className="break-words">{message}</p>
          {pausedMailing && canRelease && !releasing && <p className="text-sm text-muted-foreground">
            You can stop this order and request release of the original card hold.
          </p>}
          {ready && children}
          {ready && review.canApprove && <p className="text-sm text-foreground">
            {proofReady ? 'Approval locks the design and charges your card.' :
              'Review the front and back of this proof to enable approval.'}
          </p>}
          {error && (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          {error ? (
            <Button variant="outline" disabled={working} onClick={retry}>Refresh order status</Button>
          ) : <div className="flex flex-wrap gap-3">
            {review.canRestore && (
              <Button variant="brand" disabled={working || !account} onClick={() => submit('restore')}>
                {working ? 'Restoring link…' : 'Restore checkout link'}
              </Button>
            )}
            {review.canRetryProof && (
              <Button disabled={working} onClick={() => submit('retry')}>Retry proof</Button>
            )}
            {ready && held && !pausedPayment && (
              <Button
                onClick={() => setPending('approve')}
                disabled={working || !canApprove}
                variant="brand"
                className="h-auto min-h-10 max-w-full whitespace-normal"
              >
                {working ? <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> : <Check className="mr-2 h-4 w-4" />}
                Approve & pay {formatUsd(amount)}
              </Button>
            )}
            {approved && held && !pausedPayment && !canReconcile && (
              <Button disabled={working || !canApprove} onClick={() => setPending('approve')}>
                Check and complete payment
              </Button>
            )}
            {canReconcile && (
              <Button disabled={working} onClick={() => setPending('reconcile')}>Check existing payment</Button>
            )}
            {canRelease && (
              <Button variant="outline" onClick={() => setPending('reject')} disabled={working}>
                {releasing ? 'Check hold release' : ready ? 'Reject proof' : 'Release hold'}
              </Button>
            )}
          </div>}
        </CardContent>
      </Card>
      {pending && !error && (pending !== 'approve' || canApprove) && (!pausedMailing || (pending === 'reject' && canRelease)) && <ConfirmActionDialog
        open
        onOpenChange={open => { if (!open) setPending(null) }}
        tone={pending === 'approve' ? 'commit' : 'default'}
        title={pending === 'approve' ? 'Complete payment for this order?' :
          pending === 'reconcile' ? 'Check your existing payment?' : 'Stop this order and release the hold?'}
        amount={pending === 'approve' ? amount : undefined}
        amountCaption={approved ? 'Collected only if still due' : 'Charged now — this cannot be undone'}
        description={pending === 'approve' ? message :
          pending === 'reconcile' ? 'We will verify the existing payment before processing your approved order.' :
            'We will stop this order and request release of the hold.'}
        consequences={pending === 'approve' ? [
          approved ? 'We will collect the authorized amount only if it is still due.' : 'Your card is charged the amount above.',
          'The design is locked and cannot be changed.',
          order.recordCount === 1 ? 'One mail piece enters processing.' :
            order.recordCount.toLocaleString() + ' pieces enter processing.',
        ] : pending === 'reject' ? ['No payment is captured.', 'Your bank controls when the hold disappears.'] : undefined}
        confirmLabel={pending === 'approve' ? 'Confirm ' + formatUsd(amount) + ' payment' :
          pending === 'reconcile' ? 'Check payment' : releasing ? 'Check hold release' : 'Release hold'}
        isPending={working}
        onConfirm={() => submit(pending)}
      />}
    </>
  )
}
