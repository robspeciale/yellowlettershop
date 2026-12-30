'use client'

import Link from 'next/link'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import type { RecordedPayments } from '@/lib/admin/dashboard-contract'
import { displayCost } from '@/lib/admin/history-contract'

type Props={customers:RecordedPayments['topCustomers']}

export function TopCustomersTable({customers}:Props) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <h3 className="text-sm font-semibold">Top customers by recorded net captures</h3>
      </CardHeader>
      <CardContent>
        {!customers.length ? (
          <p className="py-4 text-sm text-muted-foreground">No customer totals to show.</p>
        ) : (
          <ol className="space-y-2">
            {customers.map((customer,i)=>(
              <li key={customer.userId}>
                <Link href={'/dashboard/admin/users/'+customer.userId} prefetch={false}
                  className="flex flex-wrap items-center gap-3 rounded-md p-2 text-sm hover:bg-muted">
                  <span className="w-5 text-center font-semibold tabular-nums">{i+1}</span>
                  <Avatar className="hidden h-8 w-8 sm:flex" aria-hidden="true">
                    <AvatarFallback>{customer.fullName?.[0]?.toUpperCase() || '?'}</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <p className="break-words font-medium">{customer.fullName || 'Profile unavailable'}</p>
                    <p className="text-xs text-muted-foreground">Account {customer.userId.slice(0,8)}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold tabular-nums">{displayCost(customer.totalSpent)}</p>
                    <p className="text-xs text-muted-foreground">
                      {customer.orderCount} {customer.orderCount===1?'capture':'captures'}
                    </p>
                  </div>
                </Link>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  )
}
