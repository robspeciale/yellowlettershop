'use client'

import { StandaloneListNotice } from './standalone-list-notice'

interface DeduplicationModalProps {
  isOpen: boolean
  onClose: () => void
  listId: string
  listName: string
  recordCount: number
  onDeduplicationComplete?: (removedCount: number) => void
}

export function DeduplicationModal({ isOpen, onClose }: DeduplicationModalProps) {
  return <StandaloneListNotice open={isOpen} onOpenChange={open => { if (!open) onClose() }}
    description="Duplicate removal is paused to protect excluded recipients. Your list has not changed." />
}
