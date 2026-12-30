'use client'

import { Suspense, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { OrderListTable } from '@/components/admin/orders/order-list-table'
import { TableSkeleton } from '@/components/admin/admin-skeleton'
import { id, listing, recorded } from '@/lib/admin/history-contract'
import { useStaffHistory } from '@/hooks/use-staff-history'

const limit = 25

export default function AdminOrdersPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={5} columns={7} />}>
      <OrderScope />
    </Suspense>
  )
}

function ClearAccountFilter() {
  return (
    <Link href="/dashboard/admin/orders" prefetch={false}
      className="text-sm font-medium underline underline-offset-4">
      Clear account filter
    </Link>
  )
}

function OrderScope() {
  const search = useSearchParams()
  if (!search) return <TableSkeleton rows={5} columns={7} />
  const keys = Array.from(search.keys())
  if (!keys.length) return <OrderHistory />
  const owner = id.safeParse(search.get('userId'))
  if (keys.length !== 1 || !owner.success) return (
    <div className="space-y-3">
      <h1 className="text-3xl font-bold tracking-tight">Order management</h1>
      <p role="alert">Invalid account filter. Reopen the account to check its orders.</p>
      <ClearAccountFilter />
    </div>
  )
  const userId = owner.data.toLowerCase()
  return <OrderHistory key={userId} userId={userId} />
}

function OrderHistory({userId}:{userId?:string}) {
  const [page,setPage] = useState(1)
  const [status,setStatus] = useState('')
  const params = new URLSearchParams({page:String(page),limit:String(limit)})
  if (userId) params.set('userId',userId)
  if (status) params.set('status',status)
  const view = useStaffHistory('/api/admin/orders?'+params,listing)
  const result = view.data?.page===page && view.data.limit===limit &&
    (!userId || view.data.orders.every(order=>order.created_by===userId)) ? view.data : null
  const start=(page-1)*limit
  return (
    <div className="space-y-6 animate-admin-fade-in">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Order management</h1>
        <p className="text-muted-foreground mt-1">
          Filter by the original order record. The status shown below includes the latest proof and mailing checks.
        </p>
      </div>
      {userId && <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <p className="min-w-0">Filtered to one account{result && <code className="ml-2 break-all">{userId}</code>}</p>
        <ClearAccountFilter />
      </div>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex flex-wrap items-center gap-2 text-sm font-medium">
          Recorded status
          <select className="rounded-md border bg-background px-3 py-2 text-sm"
            value={status} onChange={event=>{setStatus(event.target.value);setPage(1)}}>
            <option value="">All records</option>
            {recorded.options.map(value=>
              <option key={value} value={value}>{value[0].toUpperCase()+value.slice(1)}</option>)}
          </select>
        </label>
        {result && <p role="status" className="text-sm tabular-nums">
          {result.orders.length ? `Showing ${start+1}–${start+result.orders.length} of ${result.total}` :
            result.total ? 'This page is no longer available.' : 'No matching orders'}
        </p>}
      </div>
      <Card className="border-0 shadow-sm">
        <CardContent className="p-0">
          {view.kind==='loading' ? <TableSkeleton rows={5} columns={7} /> :
            result && (result.orders.length || !result.total) ? <OrderListTable orders={result.orders} /> :
              <div className="flex flex-wrap items-center gap-3 p-4" role="alert">
                <p>{view.kind==='denied' ? 'Sign in with a staff account to view orders.' :
                  'Unable to confirm this order page.'}</p>
                <Button variant="outline" onClick={view.retry}>Retry</Button>
              </div>}
        </CardContent>
      </Card>
      {(page>1 || (result && result.total>limit)) && (
        <nav aria-label="Order pages" className="flex flex-wrap items-center justify-end gap-2">
          {page>1 && <Button variant="outline" size="sm" onClick={()=>setPage(1)}>First page</Button>}
          <Button variant="outline" size="sm" disabled={page<=1} onClick={()=>setPage(page-1)}>Previous</Button>
          <Button variant="outline" size="sm" disabled={!result || page*limit>=result.total}
            onClick={()=>setPage(page+1)}>Next</Button>
        </nav>
      )}
    </div>
  )
}
