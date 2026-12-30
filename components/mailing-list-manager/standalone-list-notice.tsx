'use client'

import { Button } from '@/components/ui/button'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'

export const listOptionsNotice =
  'List creation, file imports and list settings are paused here. You can upload or enter contacts in an order.'

// An older screen can still open a dialog. Never accept a file or imply a save.
export function StandaloneListNotice({ open, onOpenChange, description = listOptionsNotice }: {
  description?: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>This option is paused</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" onClick={() => onOpenChange(false)}>Go back</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
