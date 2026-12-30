'use client'

import { StandaloneListNotice } from '../standalone-list-notice'
import type { AddListModalProps } from './types'

export function AddListModal({ open, onOpenChange }: AddListModalProps) {
  return <StandaloneListNotice open={open} onOpenChange={onOpenChange} />
}
