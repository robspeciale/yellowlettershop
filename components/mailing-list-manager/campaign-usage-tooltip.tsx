"use client"

import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { Button } from "@/components/ui/button"
import { Mail } from "lucide-react"
import type { UICampaign } from "@/lib/mailing-lists-utils/types"

interface CampaignUsageTooltipProps {
  campaigns: UICampaign[]
  onOpenModal: (campaigns: UICampaign[], title: string) => void
  title?: string
  isList?: boolean
  recordCount?: number
}

export function CampaignUsageTooltip({
  campaigns, onOpenModal, title = "Campaign Usage",
}: CampaignUsageTooltipProps) {
  const count = campaigns.length
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            aria-label={count ? `${count} linked campaign${count === 1 ? "" : "s"}` : "No campaigns shown"}
            variant="ghost"
            size="sm"
            className="h-auto min-h-8 max-w-full whitespace-normal px-1 text-muted-foreground hover:text-foreground"
            onClick={event => {
              event.stopPropagation()
              onOpenModal(campaigns, title)
            }}
          >
            <Mail aria-hidden="true" className="h-4 w-4" />
            {count ? `${count} linked` : "None shown"}
          </Button>
        </TooltipTrigger>
        <TooltipContent>Open the campaign list. Check the order for mailing status.</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}
