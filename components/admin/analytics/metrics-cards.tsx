'use client'

import Link from 'next/link'
import { ArrowUpRight, ShoppingBag, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import type { ActivityCounts } from '@/lib/admin/dashboard-contract'

function number(n:number|null) {
  return n===null ? 'Unavailable' : n.toLocaleString('en-US')
}

type Props={ metrics:ActivityCounts; checkedAt:string; onRetry:()=>void }

export function MetricsCards({metrics,checkedAt,onRetry}:Props) {
  const groups=[
    {label:'Order records',path:'orders',values:metrics.orders,icon:ShoppingBag},
    {label:'User profiles',path:'users',values:metrics.users,icon:Users},
  ]
  const incomplete=groups.some(g=>Object.values(g.values).some(v=>v===null))
  return (
    <section aria-label="Record counts" className="space-y-3">
      <div className="grid gap-4 md:grid-cols-2">
        {groups.map(({label,path,values,icon:Icon})=>(
          <Link href={'/dashboard/admin/'+path} key={path} className="min-w-0 rounded-lg" prefetch={false}>
            <Card className="h-full transition-shadow hover:shadow-md">
              <CardContent className="space-y-3 pt-5">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  <h2>{label}</h2>
                  <ArrowUpRight className="ml-auto h-4 w-4" aria-hidden="true" />
                </div>
                <p className="break-words text-2xl font-bold tracking-tight tabular-nums">{number(values.total)}</p>
                <dl className="grid gap-2 text-sm sm:grid-cols-2">
                  <div><dt className="text-muted-foreground">Created this month</dt><dd>{number(values.thisMonth)}</dd></div>
                  <div><dt className="text-muted-foreground">Created last month</dt><dd>{number(values.lastMonth)}</dd></div>
                </dl>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">
        Counts include test records. Months use UTC. Checked <time dateTime={checkedAt}>{new Date(checkedAt).toLocaleString()}</time>.
      </p>
      {incomplete && (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className="text-sm">Some record counts are unavailable.</p>
          <Button variant="outline" size="sm" onClick={onRetry}>Retry counts</Button>
        </div>
      )}
    </section>
  )
}
