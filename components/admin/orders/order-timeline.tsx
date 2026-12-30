import { Clock } from 'lucide-react'
import type { StaffEvent } from '@/lib/admin/history-contract'

// An audit entry describes the action recorded at that time. It cannot attest
// to current capture, production or delivery.
const labels:Record<StaffEvent['action'],string> = {
  order_status_changed:'Order status update',
  order_payment_captured:'Payment capture record',
  order_refunded:'Refund record',
  order_vendor_assigned:'Printer assignment',
  order_dispatched:'Printer handoff record',
  order_dispatch_status_changed:'Printer status update',
  other:'Other staff action',
}

export function OrderTimeline({entries}:{entries:StaffEvent[]|null}) {
  if (!entries) return <p role="alert">Staff history unavailable. Check the original order before taking action.</p>
  if (!entries.length) return <p className="text-sm text-muted-foreground">No staff actions recorded.</p>
  return (
    <ol className="space-y-5">
      {entries.map(entry=>(
        <li key={entry.id} className="flex gap-3 text-sm">
          <Clock aria-hidden="true" className="mt-1 h-4 w-4 shrink-0 text-muted-foreground" />
          <div>
            <p className="font-medium">{labels[entry.action]}</p>
            <p className="text-xs text-muted-foreground mt-1">
              {entry.created_at ? new Date(entry.created_at).toLocaleString() : 'Time unavailable'}
            </p>
          </div>
        </li>
      ))}
    </ol>
  )
}
