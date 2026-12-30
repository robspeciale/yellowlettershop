'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card,CardContent } from '@/components/ui/card'
import { MetricsCards } from '@/components/admin/analytics/metrics-cards'
import { RevenueChart } from '@/components/admin/analytics/revenue-chart'
import { TopCustomersTable } from '@/components/admin/analytics/top-customers-table'
import { analyticsResult,type RecordedPayments } from '@/lib/admin/dashboard-contract'
import { displayCost } from '@/lib/admin/history-contract'
import { useStaffHistory } from '@/hooks/use-staff-history'

function Payments({payments}:{payments:RecordedPayments}) {
  const {revenue,averageOrderValue,capturedOrders,topCustomers,timeline}=payments
  return (
    <section aria-label="Recorded payments" className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold">Recorded payments</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          These order records exclude test payments. Refunds reduce the original capture day in UTC.
          Confirm settlement separately with Stripe.
        </p>
      </div>
      <Card>
        <CardContent className="pt-6">
          <dl className="grid gap-5 text-sm sm:grid-cols-2 xl:grid-cols-4">
            {[
              ['Net captures to date',displayCost(revenue.total)],
              ['This month',displayCost(revenue.thisMonth)],
              ['Last month',displayCost(revenue.lastMonth)],
              ['Average per capture',averageOrderValue===null?'No captures':displayCost(averageOrderValue)],
            ].map(([label,value])=>(
              <div key={label}>
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="break-words text-xl font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          {!capturedOrders && <p role="status" className="mt-4 text-sm">No non-test captures recorded.</p>}
        </CardContent>
      </Card>
      <RevenueChart data={timeline} />
      <TopCustomersTable customers={topCustomers} />
    </section>
  )
}

export default function AdminAnalyticsPage() {
  const [days,setDays]=useState(30)
  const view=useStaffHistory('/api/admin/analytics?days='+days,analyticsResult)
  const data=view.kind==='ready' ? view.data.data : null
  const payments=data?.payments
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">Analytics</h1>
        <p className="mt-1 text-muted-foreground">Review activity recorded in Yellow Letter Shop.</p>
      </header>
      {data && <MetricsCards metrics={data.metrics} checkedAt={data.checkedAt} onRetry={view.retry} />}
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Chart period">
        <span className="text-sm text-muted-foreground">Chart period</span>
        {[7,30,90].map(d=>(
          <Button key={d} variant={days===d?'default':'outline'} size="sm"
            aria-pressed={days===d} onClick={()=>setDays(d)}>{d} days</Button>
        ))}
      </div>
      {view.kind==='loading' ? <p role="status">Checking activity…</p> :
        payments?.state==='recorded' && payments.timeline.length===days ? (
          <Payments payments={payments} />
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <p role="alert" className="text-sm">{view.kind==='denied' ? 'Staff access required.' :
              payments?.state==='review' ? 'Payment totals need review. Check the original orders and refund receipts.' :
                'Activity unavailable. Check your access and try again.'}</p>
            <Button variant="outline" size="sm" onClick={view.retry}>Retry activity</Button>
          </div>
        )}
    </div>
  )
}
