"use client"

import { ChevronRight } from "lucide-react"
import { MailingList } from "@/types/supabase"

interface BreadcrumbsProps {
  selectedList: Pick<MailingList, 'name'> | null
  onNavigateBack: () => void
}

export const Breadcrumbs = ({ selectedList, onNavigateBack }: BreadcrumbsProps) => {
  if (!selectedList) return null

  return (
    <div className="flex items-center text-sm text-muted-foreground">
      <button onClick={onNavigateBack} className="shrink-0 hover:underline">
        All Lists
      </button>
      <ChevronRight className="h-4 w-4 mx-1" />
      <span className="min-w-0 break-words">{selectedList.name}</span>
    </div>
  )
}
