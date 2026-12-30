"use client"

import { ListsTable } from "@/components/mailing-list-manager/lists-table"
import { RecordsTable } from "@/components/mailing-list-manager/records-table"

import type { UIMailingList, UICampaign } from "@/lib/mailing-lists-utils/types"
import type { EditingRecord, MailingRecordUI } from "@/types/mailing-records"

type TableViewProps = (
  | { viewMode: 'lists'; paginatedItems: UIMailingList[] }
  | { viewMode: 'records'; paginatedItems: MailingRecordUI[] }
) & {
  offset: number
  // ListsTable props
  onViewRecords: (id: string) => void
  onSort: (column: string) => void
  sortBy: { column: string; direction: "asc" | "desc" }
  availableTags: { id: string; name: string }[]
  onOpenCampaignModal: (campaigns: UICampaign[], title: string) => void
  onNameEdit: (id: string, name: string) => void
  // Modal open handlers
  onOpenVersionHistory: (id: string) => void
  // RecordsTable props
  onAddTagToRecord: (recordId: string, tagId: string) => void
  onRemoveTagFromRecord: (recordId: string, tagId: string) => void
  onUpdateRecordStatus: (recordId: string, status: string) => void
  onRecordFieldEdit: (id: string, field: string, value: string) => void
  editingRecord: EditingRecord | null
  saveRecordFieldEdit: () => void
  setEditingRecord: (value: EditingRecord | null) => void
}

export const TableView = (props: TableViewProps) => {
  return (
    <div className="rounded-md border overflow-hidden">
      {props.viewMode === 'lists' ? (
        <ListsTable
          lists={props.paginatedItems}
          offset={props.offset}
          onViewRecords={props.onViewRecords}
          onSort={props.onSort}
          sortBy={props.sortBy}
          onOpenCampaignModal={props.onOpenCampaignModal}
          onNameEdit={props.onNameEdit}
          onOpenVersionHistory={props.onOpenVersionHistory}
        />
      ) : (
        <RecordsTable
          records={props.paginatedItems}
          offset={props.offset}
          onSort={props.onSort}
          sortBy={props.sortBy}
          availableTags={props.availableTags}
          onOpenCampaignModal={props.onOpenCampaignModal}
          onAddTag={props.onAddTagToRecord}
          onRemoveTag={props.onRemoveTagFromRecord}
          onUpdateStatus={props.onUpdateRecordStatus}
          onRecordFieldEdit={props.onRecordFieldEdit}
          editingRecord={props.editingRecord}
          saveRecordFieldEdit={props.saveRecordFieldEdit}
          setEditingRecord={props.setEditingRecord}
        />
      )}
    </div>
  )
}

