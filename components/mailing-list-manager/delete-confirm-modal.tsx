'use client'

import { StandaloneListNotice } from './standalone-list-notice'

interface DeleteConfirmModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onConfirm?: () => void
  title?: string
  description?: string
}

export function DeleteConfirmModal({ open, onOpenChange }: DeleteConfirmModalProps) {
  return <StandaloneListNotice open={open} onOpenChange={onOpenChange}
    description="Deletion is paused to protect recipient exclusions and mailing history. Your list has not changed." />
}
