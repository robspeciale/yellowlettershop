"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Package, Users, FileText, Mail } from "lucide-react"
import Link from "next/link"
import { useCustomerOrders } from "@/hooks/use-customer-orders"
import { OrderStatusBadge } from "@/components/orders/order-status-badge"
import MediaUpload from "@/components/dashboard/media-upload"

function timeAgo(iso: string | null): string {
  if (!iso) return ""
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000)
  if (!Number.isFinite(mins) || mins < 0) return ""
  if (mins < 60) return `${Math.max(mins, 1)}m ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours}h ago`
  return `${Math.floor(hours / 24)}d ago`
}

export default function DashboardPage() {
  const { account, orders, error, loading, load, counts } = useCustomerOrders(undefined, "dashboard")
  const ready = Boolean(account) && !loading && !error
  const totals = ready ? counts : undefined
  // A failed count or a late result must never make an existing order look absent.
  const orderCount = totals?.orders
  const knownCount = orderCount != null && orderCount >= orders.length && (orderCount === 0 || orders.length > 0)
  const stats = [
    { title: "Total Orders", value: knownCount ? orderCount : null, icon: Package },
    { title: "Saved Designs", value: totals?.designs, icon: FileText },
    { title: "Campaigns", value: totals?.campaigns, icon: Mail },
  ]

  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3" aria-busy={loading}>
        {stats.map((stat) => (
          <Card key={stat.title}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">{stat.title}</CardTitle>
              <stat.icon aria-hidden="true" className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              {stat.value == null ? (
                <p className="text-sm text-muted-foreground">{loading ? "Loading…" : "Unavailable"}</p>
              ) : (
                <p className="text-2xl font-bold">{stat.value.toLocaleString()}</p>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-7">
        <Card className="min-w-0 lg:col-span-4">
          <CardHeader>
            <CardTitle>Recent Orders</CardTitle>
            <CardDescription>Check order status before starting another draft.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {loading ? (
              <p role="status" className="text-sm text-muted-foreground">Loading orders…</p>
            ) : !ready || (!orders.length && !knownCount) ? (
              <div className="space-y-3">
                <p role="alert" className="text-sm">{error || "Recent orders are unavailable."}</p>
                {account === null ? (
                  <Button variant="outline" size="sm" asChild>
                    <Link href="/?auth=login&redirectedFrom=/dashboard">Sign in</Link>
                  </Button>
                ) : (
                  <Button variant="outline" size="sm" onClick={load}>Retry</Button>
                )}
              </div>
            ) : orders.length === 0 ? (
              <p role="status" className="text-sm font-medium">No orders yet</p>
            ) : (
              <div className="space-y-2">
                {orders.map((order) => (
                  <Link
                    key={order.id}
                    href={`/orders/${order.id}`}
                    className="-mx-2 flex flex-wrap items-center gap-3 rounded-md p-2 transition-colors hover:bg-muted"
                  >
                    <Package aria-hidden="true" className="h-4 w-4 text-primary" />
                    <div className="flex-1">
                      <p className="text-sm font-medium">
                        Order #{order.id.split("-")[0].toUpperCase()}
                        {order.recordCount > 0 && (
                          <span className="text-muted-foreground">
                            {" · "}{order.recordCount.toLocaleString()} {order.recordCount === 1 ? "piece" : "pieces"}
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-muted-foreground">{timeAgo(order.submittedAt)}</p>
                    </div>
                    <OrderStatusBadge status={order.displayStatus} />
                  </Link>
                ))}
              </div>
            )}
            {ready && (
              <Link href="/dashboard/orders" className="inline-block text-sm font-medium underline underline-offset-4">
                View order history
              </Link>
            )}
          </CardContent>
        </Card>
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>Quick Actions</CardTitle>
            <CardDescription>Common tasks and shortcuts</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-2">
              <Link
                href="/design/customize"
                className="flex items-center rounded-md border p-3 text-sm transition-colors hover:bg-muted"
              >
                <FileText className="mr-3 h-4 w-4 text-primary" />
                Open the designer
              </Link>
              {account && <MediaUpload key={account} />}
              {ready && knownCount && (
                <Link
                  href="/orders/new?source=dashboard_create_new"
                  className="flex items-center rounded-md border p-3 text-sm transition-colors hover:bg-muted"
                >
                  <Package className="mr-3 h-4 w-4 text-primary" />
                  Start a draft
                </Link>
              )}
              <Link
                href="/dashboard/team-management"
                className="flex items-center rounded-md border p-3 text-sm transition-colors hover:bg-muted"
              >
                <Users className="mr-3 h-4 w-4 text-primary" />
                Manage Team
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
