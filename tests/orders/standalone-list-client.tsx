'use client'

import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ManagerHeader } from '@/components/mailing-list-manager/page-components/manager-header'
import { TagsDropdown } from '@/components/mailing-list-manager/tags-dropdown'
import { ListsTable } from '@/components/mailing-list-manager/lists-table'
import { AddListModal } from '@/components/mailing-list-manager/add-list-modal'
import { AddRecordModal } from '@/components/mailing-list-manager/add-record-modal'
import { EditListModal } from '@/components/mailing-list-manager/edit-list-modal'
import { CSVImportModal } from '@/components/mailing-list-manager/csv-import-modal'

import { DeleteConfirmModal } from '@/components/mailing-list-manager/delete-confirm-modal'
import { DeduplicationModal } from '@/components/mailing-list-manager/deduplication-modal'
import { VersionHistoryModal } from '@/components/mailing-list-manager/version-history-modal'

const options = ['Create list', 'Add record', 'List settings', 'CSV import', 'Delete', 'Deduplicate', 'Restore'] as const
type Option = typeof options[number]

// Test-only host. Use the actual header, table and the older dialog entry points.
export function ListExample({ id }: { id: string }) {
  const [dialog, setDialog] = useState<Option | null>(null)
  const [records, setRecords] = useState(false)
  const [unexpected, setUnexpected] = useState(0)
  const [chosen, setChosen] = useState(false)
  const refuse = () => setUnexpected(value => value + 1)
  const close = () => setDialog(null)
  const onOpenChange = (open: boolean) => { if (!open) close() }
  const list = { id, name: 'Fictional list ' + id.slice(0, 8), recordCount: 1,
    createdAt: '2026-12-15T12:00:00Z', tags: [{ id, name: 'Saved example tag' }], campaigns: [] }

  return (
    <div className="p-4 space-y-4">
      <ManagerHeader viewMode={records ? 'records' : 'lists'} selectedListId={id}
        onViewModeChange={() => setRecords(current => !current)} />
      {records ? (
        <div className="flex items-center flex-wrap gap-2">
          <p>Selected list · {list.name}</p>
          <TagsDropdown listId={id} currentTags={list.tags}
            availableTags={[...list.tags, { id: 'known', name: 'Existing example tag' }]}
            onAddTag={key => { if (key === 'known') setChosen(true); else refuse() }} />
          {chosen && <span>Existing tag selected locally</span>}
        </div>
      ) : (
        <div className="overflow-hidden">
          <ListsTable lists={[list]} sortBy={{column:'name',direction:'asc'}}
            onViewRecords={() => setRecords(true)}
            onSort={refuse}
            onNameEdit={refuse} onOpenCampaignModal={refuse}
            onOpenVersionHistory={refuse} />
        </div>
      )}
      <section aria-label="Local dialog checks" className="space-y-2">
        <p>Local test only · Older dialog requests</p>
        <div className="flex flex-wrap gap-2">
          {options.map(option => (
            <button type="button" key={option} className="rounded-md border px-3 py-2" onClick={() => setDialog(option)}>
              Try {option}
            </button>
          ))}
        </div>
        <p>Unexpected actions · {unexpected}</p>
      </section>
      <AddListModal open={dialog === 'Create list'} onOpenChange={onOpenChange} onSuccess={refuse} />
      <AddRecordModal open={dialog === 'Add record'} onOpenChange={onOpenChange} onSuccess={refuse} lists={[list]}
        onCreateNewList={async () => { refuse(); return null }} />
      <EditListModal open={dialog === 'List settings'} onOpenChange={onOpenChange} listId={id} onSuccess={refuse} />
      <CSVImportModal isOpen={dialog === 'CSV import'} onClose={close}
        listId={id} listName={list.name} onImportComplete={refuse} />
      <DeleteConfirmModal open={dialog === 'Delete'} onOpenChange={onOpenChange} title={list.name}
        description={list.id} onConfirm={refuse} />
      <DeduplicationModal isOpen={dialog === 'Deduplicate'} onClose={close} listId={id} listName={list.name}
        recordCount={1} onDeduplicationComplete={refuse} />
      <VersionHistoryModal isOpen={dialog === 'Restore'} onClose={close} listId={id} listName={list.name}
        currentVersion={1234} onVersionRestore={refuse} />
    </div>
  )
}

const root = document.querySelector('main')
if (root) createRoot(root).render(<ListExample id={crypto.randomUUID()} />)
