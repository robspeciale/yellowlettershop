"use client"

import { useMemo, useState } from "react"
import { Search, Filter, ArrowUpDown, Eye, Package, RefreshCw, AlertCircle } from "lucide-react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Skeleton } from "@/components/ui/skeleton"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { OrderStatusBadge, orderStatusLabel } from "@/components/orders/order-status-badge"
import { ORDER_STATUS_STEPS } from "@/lib/orders/order-summary"
import { useCustomerOrders } from "@/hooks/use-customer-orders"

export default function OrdersPage() {
  const state = useCustomerOrders()
  // The order search field can itself contain a private order ID.
  return <OrderHistory key={state.account} {...state} />
}

function OrderHistory({
  orders, loading, error, load, account, hasMore, loadMore, loadingMore, moreError,
}: ReturnType<typeof useCustomerOrders>) {
  const [searchQuery, setSearchQuery] = useState("")
  const [statusFilter, setStatusFilter] = useState("all")
  const [sortBy, setSortBy] = useState("recent")
  const searchId = searchQuery.trim().replace(/^#/, "").toLowerCase()
  const hasFilter = Boolean(searchId) || statusFilter !== "all"
  const ready = Boolean(account) && !loading && !error
  const partial = hasMore || loadingMore || Boolean(moreError)

  const filteredOrders = useMemo(
    () =>
      orders
        .filter((order) => {
          const matchesSearch = order.id.toLowerCase().includes(searchId)
          const matchesStatus = statusFilter === "all" || order.displayStatus === statusFilter
          return matchesSearch && matchesStatus
        })
        .sort((a, b) => {
          const aTime = a.submittedAt ? new Date(a.submittedAt).getTime() : 0
          const bTime = b.submittedAt ? new Date(b.submittedAt).getTime() : 0
          if (sortBy === "recent") return bTime - aTime
          if (sortBy === "oldest") return aTime - bTime
          if (sortBy === "total-high") return b.total - a.total
          if (sortBy === "total-low") return a.total - b.total
          return 0
        }),
    [orders, searchId, statusFilter, sortBy]
  )

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-bold tracking-tight">Order History</h1>
        {ready && !hasFilter && !partial && (
          <Button asChild>
            <Link href="/orders/new?source=dashboard_create_new">Start a draft</Link>
          </Button>
        )}
      </div>

      <div className="flex flex-col gap-4 md:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search by order id..."
            aria-label="Search by order ID"
            autoComplete="off"
            disabled={!ready}
            className="pl-9"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Select value={statusFilter} onValueChange={setStatusFilter} disabled={!ready}>
            <SelectTrigger aria-label="Filter by status" className="w-full sm:w-[200px]">
              <Filter className="mr-2 h-4 w-4" />
              <SelectValue placeholder="Filter by status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="draft">Draft</SelectItem>
              {ORDER_STATUS_STEPS.map((s) => (
                <SelectItem key={s.status} value={s.status}>
                  {orderStatusLabel(s.status)}
                </SelectItem>
              ))}
              <SelectItem value="cancelled">Cancelled</SelectItem>
              <SelectItem value="failed">Failed</SelectItem>
              <SelectItem value="review">Needs review</SelectItem>
              <SelectItem value="rejected">Proof rejected</SelectItem>
            </SelectContent>
          </Select>
          <Select value={sortBy} onValueChange={setSortBy} disabled={!ready}>
            <SelectTrigger aria-label="Sort orders" className="w-full sm:w-[190px]">
              <ArrowUpDown className="mr-2 h-4 w-4" />
              <SelectValue placeholder="Sort by" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="recent">Most Recent</SelectItem>
              <SelectItem value="oldest">Oldest First</SelectItem>
              <SelectItem value="total-high">Total (High to Low)</SelectItem>
              <SelectItem value="total-low">Total (Low to High)</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {ready && partial && (
        <p className="text-sm text-muted-foreground">
          Search, filters and sorting apply only to loaded orders. Load older orders to include them.
        </p>
      )}

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            <span>{error}</span>
            {account === null ? (
              <Button variant="outline" size="sm" asChild>
                <Link href="/?auth=login&redirectedFrom=/dashboard/orders">Sign in</Link>
              </Button>
            ) : (
              <Button variant="outline" size="sm" onClick={load}>
                <RefreshCw className="mr-2 h-3 w-3" />
                Retry
              </Button>
            )}
          </AlertDescription>
        </Alert>
      )}

      {loading ? (
        <div className="space-y-3" role="status">
          <span className="sr-only">Loading orders</span>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </div>
      ) : ready && filteredOrders.length === 0 ? (
        <div role="status" className="rounded-lg border border-dashed p-6">
          <Package aria-hidden="true" className="h-6 w-6 text-muted-foreground" />
          <h2 className="mt-3 text-lg font-semibold">
            {partial ? "No matches in loaded orders" : hasFilter ? "No orders found" : "No orders yet"}
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            {partial ? "Check older orders before starting another draft."
              : hasFilter ? "Try adjusting your search or filters." : "Your orders will appear here."}
          </p>
        </div>
      ) : ready ? (
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Order</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Pieces</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredOrders.map((order) => (
                <TableRow key={order.id} className="group">
                  <TableCell className="font-mono font-medium">
                    #{order.id.split("-")[0].toUpperCase()}
                  </TableCell>
                  <TableCell>
                    {order.submittedAt ? new Date(order.submittedAt).toLocaleDateString() : "—"}
                  </TableCell>
                  <TableCell>{order.recordCount > 0 ? order.recordCount.toLocaleString() : "—"}</TableCell>
                  <TableCell>
                    <OrderStatusBadge status={order.displayStatus} />
                  </TableCell>
                  <TableCell className="text-right">{order.totalUnavailable ? 'Unavailable' : '$'+order.total.toFixed(2)}</TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end space-x-2">
                      <Button variant="outline" size="sm" asChild>
                        <Link href={`/orders/${order.id}`}>
                          <Eye className="mr-2 h-4 w-4" />
                          Details
                        </Link>
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : null}

      {ready && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground" role="status">
            {loadingMore ? "Loading older orders…" : `${filteredOrders.length} of ${orders.length} loaded orders shown`}
          </p>
          {moreError && <p role="alert" className="text-sm text-destructive">{moreError}</p>}
          {partial && (
            <Button variant="outline" disabled={loadingMore} onClick={loadMore}>
              Load older orders
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
