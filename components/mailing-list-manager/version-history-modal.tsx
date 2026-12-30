'use client'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { historyHold } from '@/lib/mailing-lists/list-recovery'
import type { VersionScope } from '@/lib/mailing-lists/verified-list-history'
import { ListHistorySummary } from './list-history-summary'

interface VersionHistoryModalProps {
  isOpen: boolean
  onClose: () => void
  listId: string
  listName: string
  scope?: VersionScope
  currentVersion?: number
  onVersionRestore?: () => void
}

export function VersionHistoryModal({ isOpen, onClose, listId, listName, scope }: VersionHistoryModalProps) {
  if (!isOpen) return null
  return (
    <Dialog open onOpenChange={open => { if (!open) onClose() }}>
      <DialogContent className="max-h-[90dvh] max-w-[min(28rem,94vw)] overflow-y-auto">
        <DialogHeader className="min-w-0 text-left">
          <DialogTitle className="break-words pr-5">{scope ? listName + ' · Version history' : 'Version history'}</DialogTitle>
          <DialogDescription>
            Past counts are for reference only. You cannot restore recipients or undo exclusions here.
          </DialogDescription>
        </DialogHeader>
        {scope
          ? <ListHistorySummary key={listId} listId={listId} scope={scope} />
          : <p role="alert">{historyHold.error}</p>}
        <DialogFooter><Button type="button" onClick={onClose}>Done</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
