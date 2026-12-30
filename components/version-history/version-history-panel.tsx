'use client'

import type { FC } from 'react'

interface VersionHistoryPanelProps {
  mailingListId: string
  mailingListName: string
  onVersionRestored?: () => void
}

export const VersionHistoryPanel: FC<VersionHistoryPanelProps> = () => {
  return (
    <p role="status" className="text-sm text-muted-foreground">
      Open History in the Mailing List Manager to check recorded counts. Restoring recipients is paused.
    </p>
  )
}
