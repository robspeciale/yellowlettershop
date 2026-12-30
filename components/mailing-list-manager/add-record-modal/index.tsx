'use client'

import { StandaloneListNotice } from '../standalone-list-notice'
import type { AddRecordModalProps } from './types'

export function AddRecordModal({ open, onOpenChange }: AddRecordModalProps) {
  return <StandaloneListNotice open={open} onOpenChange={onOpenChange} />
}
