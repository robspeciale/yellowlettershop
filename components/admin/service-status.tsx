'use client'

import Link from 'next/link'
import { ArrowRight, CreditCard, MapPin, RefreshCw, Server } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { useStaffHistory } from '@/hooks/use-staff-history'
import { serviceResult } from '@/lib/admin/dashboard-contract'

const icons = { Supabase: Server, Stripe: CreditCard, AccuZIP: MapPin }

export function ServiceStatus({ detailed = false }: { detailed?: boolean }) {
  const view = useStaffHistory('/api/admin/health', serviceResult)

  return (
    <Card className="min-w-0">
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0">
        <h2 className="text-sm font-semibold">Service status</h2>
        {!detailed && (
          <Link href="/dashboard/admin/settings" prefetch={false}
            className="flex items-center gap-1 text-sm text-primary hover:underline">
            Details <ArrowRight aria-hidden="true" className="h-4 w-4" />
          </Link>
        )}
        {detailed && view.kind === 'ready' && (
          <Button type="button" variant="outline" size="sm" onClick={view.retry}>
            <RefreshCw aria-hidden="true" className="mr-2 h-4 w-4" /> Refresh
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {view.kind === 'loading' ? (
          <p role="status" className="text-muted-foreground">Checking staff access…</p>
        ) : view.kind === 'ready' ? (
          <>
            <dl className="divide-y">
              {view.data.data.services.map(({ name, status }) => {
                const Icon = icons[name]
                return (
                  <div key={name} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <dt className="flex items-center gap-2 font-medium">
                      <Icon aria-hidden="true" className="h-4 w-4 text-muted-foreground" />
                      {name}
                    </dt>
                    <dd>
                      <Badge variant="outline">{status === 'checked' ? 'Staff profile read' : 'Not checked'}</Badge>
                    </dd>
                  </div>
                )
              })}
            </dl>
            {detailed && (
              <p className="text-muted-foreground">
                Refresh reads your staff profile again. It makes no requests to payment or address validation services.
              </p>
            )}
            <p className="text-xs text-muted-foreground">
              Last profile check{' '}
              <time dateTime={view.data.data.checkedAt}>{new Date(view.data.data.checkedAt).toLocaleString()}</time>
            </p>
          </>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <p role="alert">{view.kind === 'denied' ? 'Staff access required.' : 'Service status unavailable.'}</p>
            <Button type="button" variant="outline" size="sm" onClick={view.retry}>Retry</Button>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

