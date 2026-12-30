'use client'

import { Button } from '@/components/ui/button'
import { useEffect, useState } from 'react'
import { Input } from '@/components/ui/input'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useListSession } from '@/components/mailing-list-manager/private-list-session'
import { VersionHistoryModal } from '@/components/mailing-list-manager/version-history-modal'
import { CampaignUsageModal } from '@/components/mailing-list-manager/campaign-usage-modal'
import { AdvancedSearch } from '@/components/mailing-list-manager/page-components/advanced-search'
import { ManagerHeader } from '@/components/mailing-list-manager/page-components/manager-header'
import { FilterBar } from '@/components/mailing-list-manager/page-components/filter-bar'
import { Breadcrumbs } from '@/components/mailing-list-manager/page-components/breadcrumbs'
import { TableView } from '@/components/mailing-list-manager/page-components/table-view'
import { useListData, type ListDirectory } from '@/hooks/filters/use-mailing-list-manager/useListData'
import { useListActions } from '@/hooks/filters/use-mailing-list-manager/useListActions'
import { useMailingListManager, type ListManager } from '@/hooks/filters/use-mailing-list-manager/useMailingListManager'

export default function MailingListManagerContent() {
  const directory = useListData()
  const { view, open, loading, failed } = directory

  if (loading) return <p className="p-4" role="status">Checking your mailing lists…</p>
  if (failed) return (
    <div className="space-y-3 p-4">
      <p role="alert">We could not verify access to this list. No records are displayed.</p>
      {view.kind === 'selected' && <Button onClick={() => open({ kind: 'lists' })}>View Lists</Button>}
      <Button variant="outline" onClick={() => window.location.reload()}>Reload page</Button>
    </div>
  )
  // Selecting another list also clears edits, page selections and open dialogs.
  return <Workspace key={view.kind === 'selected' ? 'list-' + view.id : view.kind} directory={directory} />
}

function Workspace({ directory }: { directory: ListDirectory }) {
  const manager = useMailingListManager(directory)
  // Keep focus in list filters when a change resets the table to page one.
  return <Page key={manager.viewMode === 'lists' ? 'lists' : manager.filters.currentPage} manager={manager} />
}

function Page({ manager }: { manager: ListManager }) {
  const actions = useListActions(manager)
  const [checkingTags, setCheckingTags] = useState(false)
  const [tagReadFailed, setTagReadFailed] = useState(false)
  const checkTags = async () => {
    setCheckingTags(true)
    setTagReadFailed(false)
    try {
      const rows = await manager.refreshLists()
      setTagReadFailed(!rows || rows.some(row => !row.tagsVerified))
    } catch {
      setTagReadFailed(true)
    } finally {
      setCheckingTags(false)
    }
  }
  const { viewMode, selectedList, tags, lists, open, filters, total, totalPages, recordsLoading, recordsFailed } = manager
  const { currentPage, setCurrentPage } = filters
  const ready = !recordsFailed && !recordsLoading && !filters.problem
  const showLists = () => open({ kind: 'lists' })
  if (actions.busy) return <p role="status" className="p-4">Checking the saved list…</p>
  if (actions.review) return (
    <div className="space-y-3 p-4">
      <p role="alert">{actions.notice || 'We could not confirm this change. Check the saved list before trying again.'}</p>
      <Button type="button" onClick={() => void actions.checkSavedList()}>Check saved list</Button>
    </div>
  )

  return (
    <div className="space-y-4 p-4 md:p-6 lg:p-8">
      <ManagerHeader viewMode={viewMode}
        onViewModeChange={viewMode === 'lists' ? () => open({ kind: 'all' }) : showLists}
        selectedListId={ready && !actions.exclusion && !actions.editingRecord && total > 0 ? selectedList?.id : undefined} />

      {viewMode === 'lists' ? (
        <>
          <FilterBar filters={filters} tags={tags} tagsVerified={manager.tagsVerified} />
          {!manager.tagsVerified && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <p role="alert">{tagReadFailed ? 'Personal tags are still unavailable.' :
                'We could not verify the personal tags on these lists.'}</p>
              <Button type="button" size="sm" variant="outline" disabled={checkingTags} onClick={checkTags}>
                {checkingTags ? 'Checking tags…' : 'Check tags again'}
              </Button>
            </div>
          )}
          {filters.advancedSearchOpen && (
            <div className="mt-4 rounded-md border bg-muted/50 p-4">
              <AdvancedSearch criteria={filters.advancedSearchCriteria}
                onCriteriaChange={filters.setAdvancedSearchCriteria} tagsVerified={manager.tagsVerified}
                onClose={() => filters.setAdvancedSearchOpen(false)}
                availableTags={tags} availableLists={lists.map(list => ({
                  id: list.id, name: list.name, record_count: list.record_count ?? undefined,
                }))}
              />
            </div>
          )}
          {filters.undated > 0 && (
            <p className="text-sm text-muted-foreground">
              Lists excluded because the creation date is unavailable · {filters.undated.toLocaleString()}
            </p>
          )}
          {filters.problem ? <p role="alert">{filters.problem}</p> : total > 0 && (
            <p role="status" className="text-sm text-muted-foreground">
              {total.toLocaleString()} {total === 1 ? 'list' : 'lists'} {filters.hasActiveFilters ? 'matched' : 'available'}
            </p>
          )}
        </>
      ) : selectedList ? (
        <Breadcrumbs selectedList={selectedList} onNavigateBack={showLists} />
      ) : <h2 className="text-base font-medium">Records from all accessible lists</h2>}

      {recordsLoading && <p role="status">Checking records…</p>}
      {recordsFailed && (
        <div className="space-y-3">
          <p role="alert">We could not verify these records. No rows are displayed.</p>
          <Button onClick={manager.refreshRecords}>Check records again</Button>
        </div>
      )}
      {ready && (
        <>
          {manager.visible.length > 0
            ? <PageTable key={currentPage} manager={manager} actions={actions} />
            : <p role="status">{viewMode === 'lists' ? (filters.hasActiveFilters ? 'No lists match these filters.' : 'No lists to show.') : 'No records on this page.'}</p>}
          {(currentPage > 1 || totalPages > 1) && (
            <nav aria-label="Table pages" className="flex flex-wrap items-center gap-3 text-sm">
              <Button variant="outline" disabled={currentPage === 1}
                onClick={() => setCurrentPage(Math.min(totalPages, currentPage - 1))}>Previous</Button>
              <span aria-live="polite">{currentPage <= totalPages
                ? 'Page ' + currentPage + ' of ' + totalPages
                : 'This page is no longer available'}</span>
              <Button variant="outline" disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage(currentPage + 1)}>Next</Button>
            </nav>
          )}
        </>
      )}
    </div>
  )
}

function PageTable({ manager, actions }: { manager: ListManager; actions: ReturnType<typeof useListActions> }) {
  const { viewMode, open, lists, visible, filters } = manager
  const scope = useListSession()
  const [history, setHistory] = useState<string | null>(null)
  const { campaign, exclusion, editingName, busy } = actions
  const listed = (id: string) => viewMode === 'lists' && visible.some(item => item.id === id)
    ? lists.find(list => list.id === id) : undefined
  const source = history ? listed(history) : undefined
  useEffect(() => {
    if (history && !source) setHistory(null)
  }, [history, source])
  const renaming = editingName ? listed(editingName.id) : undefined
  const row = exclusion && manager.records.find(item => item.id === exclusion.target.id)
  const parent = row && lists.find(list => list.id === row.mailing_list_id)
  const confirmedRow = !!row && row.status === 'active' && row.updated_at === exclusion?.target.version &&
    parent?.is_active && parent.id === exclusion.target.parent?.id && parent.updated_at === exclusion.target.parent.version
  const status = exclusion?.status === 'doNotContact' ? 'Do Not Contact' : 'Returned Mail'
  const recipient = row && [row.first_name, row.last_name, row.address_line1, row.address_line2,
    row.city, row.state, row.zip_code].filter(Boolean).join(' ')
  const unavailable = () => actions.setNotice('Record tagging is unavailable. Your record has not changed.')

  return (
    <>
      {actions.notice && !editingName && <p role="alert">{actions.notice}</p>}
      <TableView
        {...(manager.viewMode === 'lists'
          ? { viewMode: manager.viewMode, paginatedItems: manager.visible }
          : { viewMode: manager.viewMode, paginatedItems: manager.visible })}
        offset={(filters.currentPage - 1) * filters.itemsPerPage}
        onViewRecords={id => open({ kind: 'selected', id })}
        onSort={filters.handleSort} sortBy={filters.sortBy}
        availableTags={[]}
        onOpenCampaignModal={actions.onOpenCampaignModal}
        onNameEdit={actions.onNameEdit}
        onAddTagToRecord={unavailable} onRemoveTagFromRecord={unavailable}
        onOpenVersionHistory={setHistory}
        onUpdateRecordStatus={actions.onUpdateRecordStatus}
        onRecordFieldEdit={actions.onRecordFieldEdit}
        editingRecord={actions.editingRecord} setEditingRecord={actions.setEditingRecord}
        saveRecordFieldEdit={actions.saveRecordFieldEdit}
      />
      {source && (
        <VersionHistoryModal key={source.id + source.updated_at} isOpen listId={source.id}
          listName={source.name} onClose={() => setHistory(null)} scope={scope} />
      )}
      {renaming && editingName && (
        <Dialog open onOpenChange={open => { if (!open && !busy) actions.setEditingName(null) }}>
          <DialogContent className="max-h-[90dvh] max-w-[min(28rem,94vw)] overflow-y-auto text-left">
            <DialogHeader>
              <DialogTitle>Rename mailing list</DialogTitle>
              <DialogDescription className="break-words">Current name is {renaming.name}.</DialogDescription>
            </DialogHeader>
            <form className="min-w-0 space-y-4" onSubmit={event => {
              event.preventDefault()
              actions.saveNameEdit()
            }}>
              <label className="block space-y-2 text-sm font-medium">
                <span>New list name</span>
                <Input value={editingName.value} required maxLength={255} disabled={busy}
                  onChange={event => actions.setEditingName({ ...editingName, value: event.target.value })} />
              </label>
              {actions.notice && <p role="alert" className="text-sm">{actions.notice}</p>}
              <DialogFooter className="gap-2">
                <Button type="button" variant="outline" disabled={busy}
                  onClick={() => actions.setEditingName(null)}>Cancel</Button>
                <Button type="submit" disabled={busy || !editingName.value.trim() ||
                  editingName.value.trim() === renaming.name || editingName.version !== renaming.updated_at}>
                  {busy ? 'Saving…' : 'Save name'}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}
      {exclusion && (
        <AlertDialog open onOpenChange={open => { if (!open) actions.setExclusion(null) }}>
          <AlertDialogContent className="max-h-[90dvh] max-w-[min(28rem,94vw)] overflow-y-auto">
            <AlertDialogHeader className="min-w-0 text-left">
              <AlertDialogTitle>Mark as {status}?</AlertDialogTitle>
              <AlertDialogDescription className="break-words">
                {confirmedRow && recipient ? (
                  <>
                    <span className="mb-2 block font-medium text-foreground">{recipient}</span>
                    <span className="mb-2 block">List · {parent.name}</span>
                    Future mailings with this record will stop. Matching recipients on your other lists may also be held for review.
                    You cannot undo this here.
                  </>
                ) : 'We could not verify the recipient. Check the saved record again.'}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              {confirmedRow && recipient && (
                <AlertDialogAction disabled={busy} onClick={actions.confirmExclusion}>Confirm exclusion</AlertDialogAction>
              )}
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
      {campaign && (
        <CampaignUsageModal open onOpenChange={next => { if (!next) actions.setCampaign(undefined) }}
          campaigns={campaign.items} title={campaign.title} isList={viewMode === 'lists'} />
      )}
    </>
  )
}
