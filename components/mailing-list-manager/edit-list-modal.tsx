'use client'

import { StandaloneListNotice } from './standalone-list-notice'

interface EditListModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  listId: string | null
  onSuccess: (updatedList: unknown) => void
}

export function EditListModal({ open, onOpenChange }: EditListModalProps) {
  return <StandaloneListNotice open={open} onOpenChange={onOpenChange} />
}
