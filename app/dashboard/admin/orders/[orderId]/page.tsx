'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { refundableBalance } from '@/lib/admin/refund-review'
import { viewerHeader } from '@/lib/orders/history-page'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { ArrowLeft, User, Package } from 'lucide-react'
import { OrderTimeline } from '@/components/admin/orders/order-timeline'
import { OrderPaymentActions } from '@/components/admin/orders/order-payment-actions'
import { OrderDispatchPanel } from '@/components/admin/orders/order-dispatch-panel'
import { OrderStatusBadge } from '@/components/orders/order-status-badge'
import { detailResult, displayCost, id } from '@/lib/admin/history-contract'
import { staffActionHeaders, useStaffHistory } from '@/hooks/use-staff-history'

const services = { full_service:'Full service', ship_processed:'Ship processed', print_only:'Print only' }
const formats = {
  postcard_4x6:'4 x 6 postcard', postcard_5x7:'5 x 7 postcard', postcard_6x9:'6 x 9 postcard',
  postcard_6x11:'6 x 11 postcard', letter_8_5x11:'8.5 x 11 letter', letter_folded:'Folded letter',
}

export default function AdminOrderDetailPage() {
  const orderId = id.safeParse(useParams().orderId)
  return orderId.success ? <Detail key={orderId.data} orderId={orderId.data} /> :
    <p role="alert">Invalid order number.</p>
}

function Detail({orderId}:{orderId:string}) {
  const path='/api/admin/orders/'+orderId
  const view=useStaffHistory(path,detailResult)
  const [hold,setHold]=useState(false)
  const [refundHold,setRefundHold]=useState('')
  const onReview=useCallback(()=>setHold(true),[])
  const action=useRef<AbortController|null>(null)
  // Keep an interrupted operation above the private detail. Hiding a page
  // must remove the data without treating the previous action as resolved.
  useEffect(()=>{
    setHold(false)
    return ()=>{
      action.current?.abort()
      action.current=null
    }
  },[view.kind,view.viewer])
  if (view.kind==='loading') return <p role="status" className="text-sm py-12 text-center">Loading order…</p>
  if (view.kind!=='ready' || view.data.data.order.id!==orderId) {
    return (
      <div className="space-y-3 py-8" role="alert">
        <p>{view.kind==='denied' ? 'Sign in with a staff account to view this order.' :
          view.kind==='missing' ? 'Order not found.' : 'Unable to confirm this order. Check its history before taking action.'}</p>
        <Button variant="outline" onClick={view.retry}>Retry</Button>
      </div>
    )
  }
  const {order,user,payments,timeline,refundReview}=view.data.data
  const paused=refundReview || !!refundHold
  const handleRefund=async (piId:string,operationId:string,amount:number,reason?:string)=>{
    const payment=payments[0]
    const balance=payment && refundableBalance(payment)
    if (action.current || paused || document.hidden || !balance ||
        piId!==payment.stripe_payment_intent_id || !Number.isSafeInteger(amount) || amount<=0 ||
        amount>balance.remainingCents) throw Error('Refund requires review')
    const active=new AbortController()
    action.current=active
    const timeout=setTimeout(()=>active.abort(),15000)
    const verify=()=>{
      if (action.current!==active || active.signal.aborted || document.hidden) throw Error('Refresh staff access')
    }
    try {
      const headers={...await staffActionHeaders(view.viewer),[viewerHeader]:view.viewer}
      verify()
      setRefundHold('Refund needs review. Confirmation is pending.')
      const result=await fetch(path+'/payment',{
        method:'POST',headers,mode:'same-origin',redirect:'error',signal:active.signal,cache:'no-store',
        body:JSON.stringify({action:'refund',operationId,paymentIntentId:piId,amount,reason,
          expectedRefundedCents:balance.refundedCents}),
      })
      const receipt=await result.json()
      verify()
      if (result.headers.get(viewerHeader)!=='matched' || receipt?.operationId!==operationId) throw Error('Unmatched refund')
      if (result.status===202 && ['reserved','pending'].includes(receipt.status)) {
        setRefundHold('Refund needs review. Check the pending request before another action.')
        return
      }
      if (result.status!==200) throw Error('Refund requires review')
      if (receipt.status==='failed' || receipt.status==='canceled') {
        setRefundHold('Refund '+receipt.status+'. The original request needs review before another action.')
        return
      }
      if (receipt.status!=='succeeded') throw Error('Unknown refund status')
      setRefundHold('')
      view.retry()
    } catch {
      if (action.current===active) setRefundHold('The refund result is unconfirmed. Check the original request before another action.')
      throw Error('Refund requires review')
    } finally {
      clearTimeout(timeout)
      if (action.current===active) action.current=null
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3">
        <Button variant="ghost" size="icon" asChild>
          <Link aria-label="Back to orders" href="/dashboard/admin/orders"><ArrowLeft className="h-4 w-4" /></Link>
        </Button>
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight">Order</h1>
            <code className="text-sm font-mono bg-muted px-2 py-0.5 rounded">{orderId.slice(0,12)}</code>
            <OrderStatusBadge status={hold || paused ? 'review' : order.displayStatus} />
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            {order.created_at ? 'Created '+new Date(order.created_at).toLocaleString() : 'Creation date unavailable'}
          </p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-6 min-w-0">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm flex items-center gap-2"><User className="h-4 w-4" /> Customer</CardTitle>
            </CardHeader>
            <CardContent className="text-sm space-y-1">
              {user ? <>
                <p className="font-medium">{user.full_name || 'Name unavailable'}</p>
                <Link href={'/dashboard/admin/users/'+user.user_id} className="underline">View full profile</Link>
              </> : <p>Customer profile unavailable.</p>}
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm flex items-center gap-2">
                <Package className="h-4 w-4" /> Order details
              </CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid grid-cols-2 gap-2 text-sm">
                <dt className="text-muted-foreground">Order total</dt>
                <dd className="font-mono font-semibold">{displayCost(order.total_cost)}</dd>
                <dt className="text-muted-foreground">Records</dt>
                <dd className="font-mono">{order.record_count ?? 'Unavailable'}</dd>
                <dt className="text-muted-foreground">Service level</dt>
                <dd>{order.serviceLevel ? services[order.serviceLevel] : 'Unavailable'}</dd>
                <dt className="text-muted-foreground">Format</dt>
                <dd>{order.format ? formats[order.format] : 'Unavailable'}</dd>
              </dl>
            </CardContent>
          </Card>
          <div>
            <h2 className="text-sm font-semibold mb-3">Payments</h2>
            <OrderPaymentActions payments={payments} review={paused} reviewMessage={refundHold} onRefund={handleRefund} />
          </div>
          <div>
            <h2 className="text-sm font-semibold mb-3">Fulfillment</h2>
            {paused ? <p role="alert">Fulfillment paused. Check the original refund and printer receipts. A refund does not cancel printing.</p> :
              <OrderDispatchPanel orderId={orderId} viewer={view.viewer} onReview={onReview} />}
          </div>
        </div>
        <div>
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Staff history</CardTitle>
              <p className="text-sm text-muted-foreground">Up to 20 recent actions. Confirm the current status before acting.</p>
            </CardHeader>
            <CardContent><OrderTimeline entries={timeline} /></CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
