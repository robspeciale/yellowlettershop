'use client';

import Link from 'next/link';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import { OrderStatusBadge } from '@/components/orders/order-status-badge';
import { displayCost, displayDate, type ListedOrder } from '@/lib/admin/history-contract';
import { Button } from '@/components/ui/button';
import { Eye, ShoppingBag } from 'lucide-react';
import { AdminEmptyState } from '@/components/admin/admin-empty-state';

export function OrderListTable({ orders }: {orders:ListedOrder[]}) {
  return (
    <Table>
      <TableHeader>
        <TableRow className="border-b-2">
          <TableHead className="font-semibold">Order ID</TableHead>
          <TableHead className="font-semibold">Customer</TableHead>
          <TableHead className="font-semibold">Status</TableHead>
          <TableHead className="text-right font-semibold">Records</TableHead>
          <TableHead className="text-right font-semibold">Order total</TableHead>
          <TableHead className="font-semibold">Created</TableHead>
          <TableHead className="text-right font-semibold">View</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {orders.length === 0 && (
          <TableRow>
            <TableCell colSpan={7}>
              <AdminEmptyState
                icon={ShoppingBag}
                title="No matching orders"
                description="Check the selected status or try another filter."
              />
            </TableCell>
          </TableRow>
        )}
        {orders.map((order) => {
          const profile = order.user_profiles;
          return (
            <TableRow key={order.id} className="group hover:bg-muted/50 transition-colors">
              <TableCell>
                <code className="text-xs font-mono bg-muted px-1.5 py-0.5 rounded tracking-tight">
                  {order.id.slice(0, 8)}
                </code>
              </TableCell>
              <TableCell>
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">{profile?.full_name ?? 'Profile unavailable'}</p>
                  <p className="text-xs text-muted-foreground truncate">{order.created_by?.slice(0, 8) ?? 'Owner unavailable'}</p>
                </div>
              </TableCell>
              <TableCell>
                <OrderStatusBadge status={order.displayStatus} />
              </TableCell>
              <TableCell className="text-right font-mono text-sm tabular-nums">
                {order.record_count ?? 'Unavailable'}
              </TableCell>
              <TableCell className="text-right font-mono text-sm font-semibold tabular-nums">
                {displayCost(order.total_cost)}
              </TableCell>
              <TableCell className="text-sm text-muted-foreground">
                {displayDate(order.created_at)}
              </TableCell>
              <TableCell className="text-right">
                <Button variant="ghost" size="icon" asChild>
                  <Link aria-label={`View order ${order.id.slice(0,8)}`} href={`/dashboard/admin/orders/${order.id}`}>
                    <Eye className="h-4 w-4" />
                  </Link>
                </Button>
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
