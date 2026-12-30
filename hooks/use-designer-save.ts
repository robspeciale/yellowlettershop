"use client"

import { useCallback, useEffect, useRef, useState, type RefObject } from "react"
import type { OrderState } from "@/types/orders"
import type { useDraftSession } from "@/components/orders/private-draft-session"
import type { useDesignerHistory } from "./use-designer-history"
import type { DesignerAutosave } from "./use-designer-autosave"
import { loadDesignBackup, ownsDesignBackup, prepareDesignSave, savedRevision, sameBackup, storeDesignBackup, type ObservedBackup, type Recovery } from "@/app/design/customize/recovery"
import { linkDesign, pendingLink } from "@/app/design/customize/draft-link"

interface EditorSave {
  session: Pick<ReturnType<typeof useDraftSession>, 'owner' | 'signal' | 'request'> &
    Partial<Pick<ReturnType<typeof useDraftSession>, 'verifyOwner'>>
  observed?: ObservedBackup
  current?: () => boolean
  order: RefObject<{ id: string; updatedAt: string; state: OrderState } | null>
  doc: Pick<ReturnType<typeof useDesignerHistory>, 'documentState' | 'target' | 'confirmSave' | 'commitDocument'>
  autosave: DesignerAutosave
  loaded: boolean
  onProblem: (problem: string | null) => void
  onReturn: (draftId: string) => void
}

const always = () => true

export function useDesignerSave({
  session, order, doc, autosave, loaded, onProblem, onReturn, observed, current = always,
}: EditorSave) {
  const { documentState } = doc
  const [conflicts, setConflicts] = useState<ReadonlySet<string>>(() => new Set())
  const hasConflict = conflicts.has(doc.target.id)
  const saving = useRef(false)
  // An edit may make autosave dirty while an earlier save is still running.
  const [savingDesign, setSavingDesign] = useState(false)
  const [returning, setReturning] = useState(false)
  const [unlinked, setUnlinked] = useState<Recovery | null>(null)
  const linking = useRef(false)
  const [linkPending, setLinkPending] = useState(false)
  const [needsCopy, setNeedsCopy] = useState(false)
  const latestDocument = useRef(documentState)
  useEffect(() => { latestDocument.current = documentState }, [documentState])

  const saveDesign = useCallback(async () => {
    if (!loaded || !current() || session.signal.aborted || saving.current || returning || hasConflict || unlinked) return
    saving.current = true
    setSavingDesign(true)
    autosave.setSaving()
    const target = doc.target
    const attempt = crypto.randomUUID()
    const draft = order.current
    const remember = (snapshot: Recovery, expected?: string) =>
      storeDesignBackup(session.owner, draft?.id, { ...snapshot, attempt, draftRevision: draft?.updatedAt }, expected, observed)
    let local = false
    try {
      const { designState, request, method } = prepareDesignSave(documentState, target)
      const previous = loadDesignBackup(session.owner, draft?.id)
      if (previous?.pending || (observed && !sameBackup(previous, observed))) {
        autosave.setError(false)
        onProblem("The browser copy changed or a draft link needs checking. Check other tabs before saving more changes.")
        return
      }
      local = remember({ document: designState, target })
      const response = await session.request("/api/design/save", {
        method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(request),
      })
      if (session.verifyOwner) await session.verifyOwner()
      if (session.signal.aborted) return
      if (response.status === 409 && latestDocument.current === documentState) {
        setConflicts(previous => new Set(previous).add(target.id))
      }
      if (!response.ok) throw Error("Unconfirmed design")
      const revision = savedRevision(await response.json(), target)
      if (session.verifyOwner) await session.verifyOwner()
      if (session.signal.aborted) return
      doc.confirmSave(revision)
      if (latestDocument.current !== documentState) {
        autosave.setDirty()
        return
      }
      const saved = { ...designState, designId: target.id, updatedAt: revision }
      const snapshot = { document: saved, target: { id: target.id, previousUpdate: revision }, attempt }
      const backedUp = local && remember(snapshot, attempt)
      setNeedsCopy(!backedUp)
      autosave.setSaved(new Date(revision).toLocaleTimeString())
      onProblem(backedUp ? null : "Your design was saved online. We could not keep a recovery copy in this browser. Check other open tabs and browser storage before continuing.")
      if (backedUp) return snapshot
    } catch {
      if (session.signal.aborted) return
      if (latestDocument.current !== documentState) {
        autosave.setDirty()
        return
      }
      local = local && ownsDesignBackup(session.owner, draft?.id, attempt)
      autosave.setError(local)
      onProblem(local ? "Your browser has a copy. The online save is unconfirmed." :
        "We could not confirm a saved copy. Keep this page open and try again.")
    } finally {
      saving.current = false
      setSavingDesign(false)
    }
  }, [autosave, current, observed, doc, documentState, session, returning, loaded, hasConflict, onProblem, order, unlinked])

  const continueToOrder = async () => {
    if (linking.current || returning || !current() || session.signal.aborted) return
    linking.current = true
    try {
      let copy = unlinked
      if (!copy) {
        const saved = await saveDesign()
        if (!saved || !current() || session.signal.aborted) return
        copy = pendingLink(saved, order.current)
        if (!storeDesignBackup(session.owner, order.current?.id, copy, saved.attempt, observed)) {
          onProblem("Your design was saved. Check the browser copy before linking it to a draft.")
          return
        }
        setUnlinked(copy)
      }
      setReturning(true)
      setLinkPending(true)
      const id = await linkDesign(session, order.current, copy, Boolean(unlinked), current, observed)
      if (!session.signal.aborted && current()) onReturn(id)
      else setReturning(false)
    } catch {
      if (session.signal.aborted) return
      setReturning(false)
      onProblem("Your artwork was saved. We could not confirm the order draft. Check the original draft before continuing.")
    } finally {
      linking.current = false
      setLinkPending(false)
    }
  }

  const startSeparateCopy = () => {
    if (!hasConflict || !current() || session.signal.aborted) return
    doc.commitDocument(documentState, true)
    onProblem(null)
  }

  return {
    saveDesign, savingDesign, continueToOrder, returning, linkPending, unlinked,
    setUnlinked, hasConflict, startSeparateCopy, needsCopy,
  }
}
