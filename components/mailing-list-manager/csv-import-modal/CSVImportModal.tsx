'use client'

import { StandaloneListNotice } from '../standalone-list-notice'

interface CSVImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  listId: string;
  listName: string;
  onImportComplete?: (recordCount: number) => void;
}

export function CSVImportModal({ isOpen, onClose }: CSVImportModalProps) {
  return <StandaloneListNotice open={isOpen} onOpenChange={open => { if (!open) onClose() }} />
}
