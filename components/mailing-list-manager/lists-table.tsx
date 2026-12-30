"use client"
import { Button } from "@/components/ui/button"
import type { UIMailingList as ListRow, UICampaign } from "@/lib/mailing-lists-utils/types"
import { Badge } from "@/components/ui/badge"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { Pencil, ChevronUp, ChevronDown, History } from "lucide-react"
import { CampaignUsageTooltip } from "./campaign-usage-tooltip"
import { CustomizableTable, type ColumnDef } from "./customizable-table"
import { formatDate } from "@/lib/utils"
import { listTime } from "@/lib/mailing-lists-utils/dates"
import { useMemo } from "react"

interface ListsTableProps {
  lists: ListRow[]
  offset?: number
  sortBy: { column: string; direction: "asc" | "desc" }
  onSort: (column: string) => void
  onViewRecords: (id: string) => void
  onNameEdit: (id: string, name: string) => void
  onOpenCampaignModal: (campaigns: UICampaign[], title: string) => void
  onOpenVersionHistory: (id: string) => void
}

export const ListsTable = ({
  lists,
  offset = 0,
  sortBy,
  onSort,
  onViewRecords,
  onNameEdit,
  onOpenCampaignModal,
  onOpenVersionHistory,
}: ListsTableProps) => {
  const columns = useMemo<ColumnDef<ListRow>[]>(
    () => {
      const heading = (column: string, label: string) => {
        const active = sortBy.column === column
        const Icon = sortBy.direction === 'asc' ? ChevronUp : ChevronDown
        const direction = active && sortBy.direction === 'asc' ? 'descending' : 'ascending'
        return (
          <button type="button" className="flex items-center rounded-sm focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={'Sort by ' + label + ', ' + direction} onClick={() => onSort(column)}>
            {label}
            {active && <Icon aria-hidden className="ml-1 h-4 w-4" />}
          </button>
        )
      }
      return [
        {
          id: "rowNumber",
          header: "Row",
          cell: (list, index) => (index !== undefined ? index + 1 : ""),
          enableSorting: false,
          minWidth: 60,
          maxWidth: 60,
          hidden: true, // Hidden by default but can be toggled
        },
        {
          id: "actions",
          header: "Actions",
          cell: (list) => (
            <div className="flex items-center gap-2 flex-wrap">
              <button type="button" className="w-full break-words whitespace-normal text-left text-sm font-medium underline xl:hidden"
                onClick={() => onViewRecords(list.id)} aria-label={`View records in ${list.name}`}>
                {list.name}
              </button>
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button type="button" variant="outline" size="sm" aria-label={`Rename ${list.name}`}
                      onClick={() => onNameEdit(list.id, list.name)}>
                      <Pencil className="mr-1 h-4 w-4" />Rename
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>Rename this list</TooltipContent>
                </Tooltip>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button type="button" variant="outline" size="sm" aria-label={`Version history for ${list.name}`}
                      onClick={() => onOpenVersionHistory(list.id)}>
                      <History className="mr-1 h-4 w-4" />History
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>View recorded counts</TooltipContent>
                </Tooltip>
              </TooltipProvider>
            </div>
          ),
          enableSorting: false,
          minWidth: 240,
        },
        {
          id: "tags",
          header: "Tags",
          cell: (list) => (
            <div className="flex flex-wrap gap-1 items-center">
              {list.tags.map(tag => (
                <Badge key={tag.id} variant="outline">{tag.name}</Badge>
              ))}
            </div>
          ),
          enableSorting: false,
          minWidth: 200,
          maxWidth: 250, // Add a maximum width constraint
        },
        {
          id: "campaigns",
          header: "Campaigns",
          cell: (list) => (
            <div className="flex items-center">
              <CampaignUsageTooltip
                campaigns={list.campaigns}
                onOpenModal={(campaigns) => onOpenCampaignModal(campaigns, `Campaign Usage: ${list.name}`)}
                title={`Campaign Usage: ${list.name}`}
                isList={true}
                recordCount={list.recordCount}
              />
            </div>
          ),
          enableSorting: false,
          minWidth: 150,
        },
        {
          id: "id",
          header: heading("id", "ID"),
          cell: (list) => list.id,
          enableSorting: true,
          minWidth: 80,
          maxWidth: 100,
          hidden: true, // Hidden by default but can be toggled
        },
        {
          id: "name",
          header: heading("name", "List Name"),
          cell: (list) => (
            <button type="button" className="text-left hover:underline" onClick={() => onViewRecords(list.id)}>
              {list.name}
            </button>
          ),
          enableSorting: true,
          minWidth: 200,
          maxWidth: 250, // Add a maximum width constraint
          autoSize: true,
        },
        {
          id: "recordCount",
          header: heading("recordCount", "Records"),
          cell: (list) => list.recordCount.toLocaleString(),
          enableSorting: true,
          minWidth: 120,
        },
        {
          id: "createdAt",
          header: heading("createdAt", "Created Date"),
          cell: (list) => listTime(list.createdAt) === null ? "Unknown" : formatDate(list.createdAt),
          enableSorting: true,
          minWidth: 150,
        },
        {
          id: "createdBy",
          header: "Created By",
          cell: (list) => list.createdBy || "Unknown",
          enableSorting: false,
          minWidth: 150,
        },
        {
          id: "modifiedDate",
          header: heading("modifiedDate", "Modified Date"),
          cell: (list) => listTime(list.modifiedDate) === null ? "Unknown" : formatDate(list.modifiedDate!),
          enableSorting: true,
          minWidth: 150,
        },
        {
          id: "modifiedBy",
          header: "Modified By",
          cell: (list) => list.modifiedBy || "Unknown",
          enableSorting: false,
          hidden: true,
          minWidth: 150,
        },
      ]
    },
    [
      sortBy,
      onSort,
      onViewRecords,
      onNameEdit,
      onOpenCampaignModal,
      onOpenVersionHistory,
    ],
  )

  return (
    <CustomizableTable
      data={lists}
      columns={columns}
      viewMode="lists"
      storageKeyPrefix="mailing-lists"
      renderRow={(list, visibleColumns, columnStates, index) => (
        <tr key={list.id} className="hover:bg-muted/50">
          {visibleColumns.map((column) => (
            <td
              key={`${list.id}-${column.id}`}
              className={`py-3 overflow-hidden text-ellipsis whitespace-nowrap ${
                column.id === "actions"
                    ? "sticky bg-white dark:bg-gray-950 z-10 px-2 border-r border-gray-200 dark:border-gray-700"
                    : "px-4"
              }`}
              style={{
                width:
                  column.id === "rowNumber"
                    ? "60px"
                    : column.id === "id"
                      ? "100px"
                      : column.id === "actions"
                        ? "240px"
                        : `${columnStates[column.id]?.width || column.minWidth || 150}px`,
                minWidth: column.minWidth || "auto",
                left: column.id === "actions" ? 0 : undefined,
                boxShadow:
                  column.id === "actions" ? "4px 0 6px -2px rgba(0, 0, 0, 0.1)" : undefined,
                whiteSpace: "nowrap", // Add this line
                overflow: "hidden", // Add this line
                textOverflow: "ellipsis", // Add this line
              }}
            >
              {column.cell ? column.cell(list, offset + index) : null}
            </td>
          ))}
        </tr>
      )}
    />
  )
}
