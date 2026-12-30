'use client'

import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { formatDate } from '@/lib/utils'
import type { UIMailingList } from '@/lib/mailing-lists-utils/types'
import { CampaignUsageTooltip } from './campaign-usage-tooltip'
import { CampaignUsageModal } from './campaign-usage-modal'
import { useState } from 'react'

interface MobileListCardProps {
  list: UIMailingList
  onUseInOrder: () => void
  // Older callers may still provide these. Only the session-bound manager
  // can check an edit against the current revision.
  onEdit?: () => void
  onDelete?: () => void
  onNameEdit?: () => void
  onAddTag?: (tagId: string) => void
  onRemoveTag?: (tagId: string) => void
  availableTags?: UIMailingList['tags']
}

export function MobileListCard({ list, onUseInOrder }: MobileListCardProps) {
  const [expanded, setExpanded] = useState(false)
  const [campaignsOpen, setCampaignsOpen] = useState(false)
  return (
    <Card>
      <CardContent className="space-y-3 break-words p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-lg font-medium">{list.name}</h3>
            <p className="text-sm text-muted-foreground">
              {list.recordCount.toLocaleString()} {list.recordCount === 1 ? 'record' : 'records'}
            </p>
          </div>
          <Button type="button" variant="outline" size="sm" aria-expanded={expanded}
            onClick={() => setExpanded(value => !value)}>{expanded ? 'Collapse' : 'Expand'}</Button>
        </div>
        {expanded && (
          <div className="space-y-3 border-t pt-3 text-sm">
            <dl className="space-y-1">
              <div><dt className="text-muted-foreground">Created</dt>
                <dd>{list.createdAt ? formatDate(list.createdAt) : 'Unknown'} {list.createdBy}</dd></div>
              <div><dt className="text-muted-foreground">Modified</dt>
                <dd>{list.modifiedDate ? formatDate(list.modifiedDate) : 'Unknown'} {list.modifiedBy}</dd></div>
            </dl>
            <div className="flex flex-wrap gap-1">
              {list.tags.map(tag => <Badge key={tag.id} variant="outline">{tag.name}</Badge>)}
            </div>
            <CampaignUsageTooltip campaigns={list.campaigns} onOpenModal={() => setCampaignsOpen(true)} isList />
            <p className="text-muted-foreground">Use the Mailing List Manager to change this list.</p>
            <Button type="button" variant="outline" onClick={onUseInOrder}>Use in Order</Button>
          </div>
        )}
      </CardContent>
      {expanded && campaignsOpen && (
        <CampaignUsageModal open onOpenChange={setCampaignsOpen} campaigns={list.campaigns}
          title={'Linked campaigns for ' + list.name} />
      )}
    </Card>
  )
}
