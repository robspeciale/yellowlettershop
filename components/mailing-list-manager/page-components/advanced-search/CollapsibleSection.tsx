'use client'

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Badge } from '@/components/ui/badge'
import { ChevronDown, ChevronUp } from 'lucide-react'
import type { CollapsibleSectionProps } from './types'

export const selectClass = 'h-10 min-w-0 max-w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring'

export function CollapsibleSection({
  title, icon: Icon, isOpen, onToggle, badge, children,
}: CollapsibleSectionProps) {
  const Chevron = isOpen ? ChevronUp : ChevronDown
  return (
    <Collapsible open={isOpen} onOpenChange={onToggle} className="min-w-0">
      <CollapsibleTrigger type="button" className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring">
        <Icon aria-hidden className="h-4 w-4 shrink-0" />
        <span className="text-sm font-semibold">{title}</span>
        {!!badge && <Badge variant="outline">{badge}</Badge>}
        <Chevron aria-hidden className="ml-auto h-4 w-4 shrink-0" />
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-2 pt-2">
        {children}
      </CollapsibleContent>
    </Collapsible>
  )
}
