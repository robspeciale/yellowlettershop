import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { ScrollArea } from "@/components/ui/scroll-area"
import type { UICampaign } from "@/lib/mailing-lists-utils/types"

interface CampaignUsageModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  campaigns: UICampaign[]
  title: string
  isList?: boolean
  recordCount?: number
}

export function CampaignUsageModal({ open, onOpenChange, campaigns, title }: CampaignUsageModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title || 'Linked campaigns'}</DialogTitle>
          <DialogDescription>
            Campaigns can include planned or canceled mailings. Check the order for mailing status.
          </DialogDescription>
        </DialogHeader>
        {campaigns.length === 0 ? (
          <p className="text-sm text-muted-foreground">No campaign links are available here.</p>
        ) : (
          <ScrollArea className="max-h-80">
            <ul className="space-y-3">
              {campaigns.map(campaign => (
                <li key={campaign.id} className="break-words">
                  <div className="font-medium">{campaign.name || `Campaign ${campaign.id}`}</div>
                  {campaign.orderId && <div className="text-sm text-muted-foreground">Order #{campaign.orderId}</div>}
                </li>
              ))}
            </ul>
          </ScrollArea>
        )}
      </DialogContent>
    </Dialog>
  )
}
