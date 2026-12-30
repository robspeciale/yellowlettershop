"use client"

import { useCallback, useState } from "react"
import { createDesignerDocument } from "@/components/designer/designer-templates"
import type { DesignerDocument } from "@/types/designer"

// An unsaved copy owns its own request ID. All edits in that copy share
// the same destination, including history entries created before a reply.
export type SaveTarget = { id: string; previousUpdate?: string }
type Entry = { document: DesignerDocument; target: SaveTarget }
type History = { entries: Entry[]; index: number }

export function useDesignerHistory(markDirty: () => void) {
  const [{ entries, index }, setHistory] = useState<History>(() => ({
    entries: [{ document: createDesignerDocument(), target: { id: "" } }], index: 0,
  }))
  const active = entries[index]
  const hydrate = useCallback((document: DesignerDocument, target?: SaveTarget) => {
    const first = target ?? (document.designId ?
      { id: document.designId, previousUpdate: document.updatedAt } : { id: crypto.randomUUID() })
    setHistory({ entries: [{ document, target: first }], index: 0 })
  }, [])

  const commitDocument = useCallback((document: DesignerDocument, newCopy = false) => {
    const copy = newCopy ? { id: crypto.randomUUID() } : null
    const time = new Date().toISOString()
    setHistory(current => {
      const target: SaveTarget = copy ?? current.entries[current.index].target
      const next = { ...document, updatedAt: time, designId: target.previousUpdate ? target.id : undefined }
      const entries = [...current.entries.slice(0, current.index + 1), { document: next, target }]
      return { entries, index: entries.length - 1 }
    })
    markDirty()
  }, [markDirty])

  // A delayed save can confirm the old copy even when another template
  // is open. It cannot assign its ID or contents to the new one.
  const confirmSave = useCallback((revision: string) => {
    const saved = { id: active.target.id, previousUpdate: revision }
    setHistory(current => ({
      ...current,
      entries: current.entries.map(entry => {
        if (entry.target !== active.target) return entry
        const document = { ...entry.document, designId: active.target.id }
        if (entry === active) document.updatedAt = revision
        return { document, target: saved }
      }),
    }))
  }, [active])

  const navigate = useCallback((delta: number) => {
    const next = index + delta
    if (next < 0 || next >= entries.length) return
    setHistory(current => current.entries[next] ? { ...current, index: next } : current)
    markDirty()
  }, [entries, index, markDirty])

  return {
    documentState: active.document, target: active.target,
    history: entries, historyIndex: index,
    hydrate, commitDocument, confirmSave,
    handleUndo: () => navigate(-1),
    handleRedo: () => navigate(1),
  }
}
