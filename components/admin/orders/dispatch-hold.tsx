import { Truck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import type { MailingReview } from '@/lib/orders/order-summary'

const instructions = {
  'disabled': {
    title: 'Printer submission on hold',
    text: 'New submissions and retries are disabled until the supplier confirms the proof workflow. Keep this order on hold.',
  },
  'proof-only': {
    title: 'Proof only · Printing on hold',
    text: 'This request covers proof preparation only. Check the original receipt before taking any action. Do not resend or release it.',
  },
  'excluded': {
    title: 'Mailing on hold · Excluded recipient',
    text: 'Verify the exclusion against the approved list. A change to the recipients requires a new quote, proof and customer approval.',
  },
  'unverified': {
    title: 'Mailing on hold · Check recipients',
    text: 'Check list access, validation age, recipient choices and quantities against the approved version. Preserve the original list.',
  },
  'sender': {
    title: 'Mailing on hold · Check sender',
    text: 'Verify the original sender and return address against the saved order. Keep the original proof. A change requires a new proof and customer approval.',
  },
  'production': {
    title: 'Mailing on hold · Check production',
    text: 'Match the approved files and mailing instructions to the original printer attempt. Verify the production release, current printer status and any previous shipment notice before taking action.',
  },
} as const

export function DispatchHold({ reason, onRefresh }: {
  reason: 'disabled' | 'proof-only' | MailingReview
  onRefresh?: () => void
}) {
  const review = reason !== 'disabled' && reason !== 'proof-only'
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-sm">
          <Truck aria-hidden="true" className="h-4 w-4 shrink-0" />
          {instructions[reason].title}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p role="status" className="text-muted-foreground">{instructions[reason].text}</p>
        {review && <>
          <p>Pause this order. Reconcile the original payment and any printer receipt. Do not charge again, resend or release.</p>
          <p className="text-muted-foreground">Rob must acknowledge within 15 minutes. Kim takes over if he is unavailable or misses that deadline. Escalate unresolved cases 30 minutes after detection.</p>
        </>}
        {onRefresh && <Button size="sm" variant="outline" onClick={onRefresh}>Refresh status</Button>}
      </CardContent>
    </Card>
  )
}
