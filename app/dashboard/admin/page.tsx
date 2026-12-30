'use client'

import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Users, ShoppingBag, DollarSign, BarChart3, ArrowRight } from 'lucide-react'
import Link from 'next/link'
import { ServiceStatus } from '@/components/admin/service-status'
import { MetricsCards } from '@/components/admin/analytics/metrics-cards'
import { countResult } from '@/lib/admin/dashboard-contract'
import { useStaffHistory } from '@/hooks/use-staff-history'

const links=[
  {label:'Manage users',href:'/dashboard/admin/users',icon:Users},
  {label:'View orders',href:'/dashboard/admin/orders',icon:ShoppingBag},
  {label:'Update pricing',href:'/dashboard/admin/pricing',icon:DollarSign},
  {label:'View analytics',href:'/dashboard/admin/analytics',icon:BarChart3},
]

export default function AdminHomePage() {
  const view=useStaffHistory('/api/admin/analytics?view=counts',countResult)
  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">Admin Dashboard</h1>
        <p className="mt-1 text-muted-foreground">Check order activity and staff access.</p>
      </header>
      {view.kind==='ready' ? (
        <MetricsCards {...view.data.data} onRetry={view.retry} />
      ) : view.kind==='loading' ? (
        <p role="status">Checking record counts…</p>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert">{view.kind==='denied'?'Staff access required.':'Record counts unavailable.'}</p>
          <Button variant="outline" size="sm" onClick={view.retry}>Retry counts</Button>
        </div>
      )}
      <div className="grid gap-6 lg:grid-cols-2">
        <ServiceStatus />
        {view.kind==='ready' && (
          <Card>
            <CardHeader><h2 className="text-sm font-semibold">Quick actions</h2></CardHeader>
            <CardContent>
              <div className="grid gap-2 sm:grid-cols-2">
                {links.map(link=>(
                  <Link key={link.href} href={link.href} prefetch={false}
                    className="flex items-center gap-3 rounded-md border p-3 text-sm font-medium hover:bg-muted">
                    <link.icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                    {link.label}
                    <ArrowRight aria-hidden="true" className="ml-auto h-4 w-4" />
                  </Link>
                ))}
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  )
}
