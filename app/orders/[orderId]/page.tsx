"use client"

import { use } from 'react'
import Link from 'next/link'
import { ArrowLeft, Check, Mail, AlertCircle, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Skeleton } from '@/components/ui/skeleton'
import { OrderStatusBadge } from '@/components/orders/order-status-badge'
import { ArchivedProof, OrderProof, useOrderProof } from '@/components/orders/order-proof'
import { ORDER_STATUS_STEPS, orderRecoveryMessage, statusProgress } from '@/lib/orders/order-summary'
import { ProofDecision } from '@/components/orders/proof-decision'
import { useCustomerOrders } from '@/hooks/use-customer-orders'

function formatDate(iso: string | null): string {
  if (!iso) return ''
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export default function OrderStatusPage({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = use(params)
  const { orders, account, error, loading, load } = useCustomerOrders(orderId)
  const order = orders[0]?.id === orderId ? orders[0] : undefined
  const proof = useOrderProof(order)
  const progress = order ? statusProgress(order.displayStatus) : -1
  const offPath = order && progress === -1
  const historyFor = (status: string): string | null => {
    if (!order) return null
    if (status === 'submitted') return order.submittedAt
    if (status === 'proof_approved') return order.proofApprovedAt
    return null
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      <Button asChild variant="ghost" size="sm" className="mb-6 -ml-2 text-gray-600">
        <Link href="/dashboard/orders">
          <ArrowLeft className="mr-2 h-4 w-4" />
          All orders
        </Link>
      </Button>

      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-9 w-64" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-72 w-full" />
        </div>
      ) : error ? (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription className="flex items-center justify-between">
            <span>{error}</span>
            {account === null ? (
              <Button variant="outline" size="sm" asChild>
                <Link href={'/?auth=login&redirectedFrom=' + encodeURIComponent('/orders/' + orderId)}>Sign in</Link>
              </Button>
            ) : (
              <Button variant="outline" size="sm" onClick={load}>
                <RefreshCw className="mr-2 h-3 w-3" />
                Retry
              </Button>
            )}
          </AlertDescription>
        </Alert>
      ) : order ? (
        <>
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold tracking-tight">
                Order <span className="font-mono">#{order.id.split('-')[0].toUpperCase()}</span>
              </h1>
              <p className="text-sm text-gray-500">{order.displayStatus==='draft' ? 'Created' : 'Order date'} {formatDate(order.submittedAt)}</p>
            </div>
            <OrderStatusBadge status={order.displayStatus} />
          </div>

          {/* Order facts */}
          <Card className="mb-6">
            <CardContent className="grid grid-cols-2 gap-4 p-5 sm:grid-cols-3">
              <div>
                <div className="text-xs uppercase tracking-wide text-gray-500">Total</div>
                <div className="text-lg font-semibold">{order.totalUnavailable ? 'Unavailable' : '$'+order.total.toFixed(2)}</div>
              </div>
              <div>
                <div className="text-xs uppercase tracking-wide text-gray-500">Mail pieces</div>
                <div className="text-lg font-semibold">{order.recordCount > 0 ? order.recordCount.toLocaleString() : 'Unavailable'}</div>
              </div>
              <div>
                <div className="text-xs uppercase tracking-wide text-gray-500">Mail class</div>
                <div className="text-lg font-semibold capitalize">
                  {order.mailClass?.replace(/_/g, ' ') ?? '—'}
                </div>
              </div>
              {order.trackingNumber && (
                <div>
                  <div className="text-xs uppercase tracking-wide text-gray-500">Tracking</div>
                  <div className="text-lg font-semibold">
                    <span className="font-mono text-base">{order.trackingNumber}</span>
                    {order.trackingCarrier && (
                      <span className="ml-1 text-sm text-gray-500">({order.trackingCarrier})</span>
                    )}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Proof access */}
          {order.proofUrl && (order.displayStatus !== 'proof_ready' || !order.proofRevision) && (
            <Card className="mb-6 border-amber-200 bg-amber-50">
              <CardContent className="flex flex-wrap items-center justify-between gap-3 p-5">
                <div className="flex items-center gap-3">
                  <Mail className="h-5 w-5 text-amber-600" />
                  <div>
                    <div className="font-medium text-amber-900">Design proof</div>
                    <div className="text-sm text-amber-700">Print-accurate PDF of your mail piece</div>
                  </div>
                </div>
                <ArchivedProof key={order.proofUrl} url={order.proofUrl} />
              </CardContent>
            </Card>
          )}

          <ProofDecision
            key={[account, order.id, order.proofRevision, order.mailingReview, order.paymentReview].join('/')}
            account={account} order={order} proofReady={proof.reviewed} retry={load}
          >
            {order.proofRevision || !order.proofUrl ? (
              <OrderProof file={proof.file} retry={load} onDisplay={proof.onDisplay} />
            ) : <p>This proof needs support review before payment.</p>}
          </ProofDecision>

          {/* Off-path banner */}
          {offPath && !order.mailingReview && (
            <Alert variant="destructive" className="mb-6">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>{orderRecoveryMessage(order)}</AlertDescription>
            </Alert>
          )}

          {/* Timeline */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Order progress</CardTitle>
            </CardHeader>
            <CardContent>
              <ol className="relative space-y-0">
                {ORDER_STATUS_STEPS.map((step, i) => {
                  const reached = !offPath && i <= progress
                  const current = !offPath && i === progress
                  const at = historyFor(step.status)
                  const isLast = i === ORDER_STATUS_STEPS.length - 1
                  return (
                    <li key={step.status} className="relative flex gap-4 pb-8 last:pb-0">
                      {!isLast && (
                        <span
                          aria-hidden
                          className={`absolute left-[15px] top-8 h-[calc(100%-16px)] w-0.5 ${
                            !offPath && i < progress ? 'bg-amber-400' : 'bg-gray-200'
                          }`}
                        />
                      )}
                      <span
                        className={`relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 ${
                          reached
                            ? 'border-amber-400 bg-amber-400 text-white'
                            : 'border-gray-200 bg-white text-gray-300'
                        } ${current ? 'ring-4 ring-amber-100' : ''}`}
                      >
                        {reached ? <Check className="h-4 w-4" strokeWidth={3} /> : <span className="h-2 w-2 rounded-full bg-current" />}
                      </span>
                      <div className="pt-1">
                        <div className={`font-medium ${reached ? 'text-gray-900' : 'text-gray-400'}`}>
                          {step.label}
                        </div>
                        {at && <div className="text-xs text-gray-500">{formatDate(at)}</div>}
                        {current && !at && (
                          <div className="text-xs font-medium text-amber-600">Current stage</div>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ol>
            </CardContent>
          </Card>
        </>
      ) : null}
    </div>
  )
}
