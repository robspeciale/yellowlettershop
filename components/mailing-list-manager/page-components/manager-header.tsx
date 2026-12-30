"use client"

import { Button } from "@/components/ui/button"
import { Package } from "lucide-react"
import { listOptionsNotice } from "../standalone-list-notice"
import Link from "next/link"

interface ManagerHeaderProps {
  viewMode: "lists" | "records"
  onViewModeChange: () => void
  isViewChangeDisabled?: boolean
  selectedListId?: string // For order creation when viewing records
}

export const ManagerHeader = ({
  viewMode,
  onViewModeChange,
  isViewChangeDisabled = false,
  selectedListId,
}: ManagerHeaderProps) => {
  return (
    <div className="flex flex-col md:flex-row md:items-center md:justify-between space-y-4 md:space-y-0">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold">Mailing List Manager</h1>
        <p role="status" className="text-sm text-muted-foreground">{listOptionsNotice}</p>
        {viewMode === 'records' && selectedListId && (
          <p className="text-sm font-medium">Create Order uses all eligible records in this list, across every page.</p>
        )}
        <p className="text-sm text-muted-foreground">To protect exclusions, deletion, duplicate removal, bulk edits and restores are paused.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {viewMode === 'records' && selectedListId && (
          <Button asChild variant="default">
            <Link href={`/orders/new?listId=${selectedListId}&source=mailing_list_manager`}>
              <Package className="mr-2 h-4 w-4" />
              Create Order
            </Link>
          </Button>
        )}
        <Button onClick={onViewModeChange} disabled={isViewChangeDisabled} data-testid="view-mode-toggle">
          {viewMode === 'lists' ? 'View All Records' : 'View Lists'}
        </Button>
      </div>
    </div>
  )
}
