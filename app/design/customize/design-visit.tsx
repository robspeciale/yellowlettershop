"use client"

import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import type { DesignerDocument } from '@/types/designer'
import type { SaveTarget } from '@/hooks/use-designer-history'
import type { useDraftSession } from '@/components/orders/private-draft-session'
import { preserveDesign, type ObservedBackup } from './recovery'

const id = z.string().uuid()
const editorPath = '/design/customize'

function route(query: string) {
  const params = new URLSearchParams(query)
  const ids = params.getAll('draftId')
  if (params.has('draft') || ids.length > 1 || (ids.length === 1 && !id.safeParse(ids[0]).success)) {
    return { key:'invalid', draft:undefined, invalid:true }
  }
  const draft = ids[0]?.toLowerCase()
  return { key:draft ?? 'standalone', draft, invalid:false }
}

export type EditorVisit = {
  id?: string
  switching: boolean
  current: () => boolean
  advance: () => void
}

export function DesignVisit({ children }: { children: (visit: EditorVisit) => ReactNode }) {
  const query = useSearchParams().toString()
  const next = route(query)
  const [open, setOpen] = useState(() => next)
  const switching = open.key !== next.key
  const current = useCallback(() => window.location.pathname === editorPath &&
    route(window.location.search).key === open.key, [open.key])
  const advance = useCallback(() => {
    if (window.location.pathname !== editorPath) return
    const destination = route(window.location.search)
    if (destination.key === next.key) setOpen(previous => previous === open ? destination : previous)
  }, [next.key, open])
  useEffect(() => {
    if (switching && open.invalid) advance()
  }, [switching, open.invalid, advance])
  if (open.invalid) return <p className="px-6 py-12" role="alert">
    This link does not identify one design. Open the saved draft from your dashboard.
  </p>
  return children({ id:open.draft, switching, current, advance })
}

export function RecoveryHold({ draftId, retry }: { draftId?: string; retry: () => void }) {
  const router = useRouter()
  const original = draftId ? editorPath + '?draftId=' + encodeURIComponent(draftId) : editorPath
  return (
    <section className="mx-auto max-w-xl space-y-4 px-6 py-12">
      <p role="alert">Your latest changes are still in this tab. Check your browser storage and other open copies before switching designs.</p>
      <Button onClick={() => router.replace(original)}>Return to current design</Button>
      <Button variant="outline" onClick={retry}>Retry saving a browser copy</Button>
    </section>
  )
}

type Transition = {
  visit: EditorVisit
  session: ReturnType<typeof useDraftSession>
  draft: { id:string; updatedAt:string } | null
  observed: ObservedBackup
  artwork: DesignerDocument
  target: SaveTarget
  busy: boolean
  changed: boolean
}

// Keep the original history mounted (but never visible) until outstanding
// receipts settle. A local copy cannot imply a successful online save.
export function useDesignTransition({
  visit: { switching, advance }, session, draft, observed, artwork, target, busy, changed,
}: Transition) {
  const [blocked, setBlocked] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const preserve = useCallback(() => !changed || (!session.signal.aborted &&
    preserveDesign(session.owner,draft,observed,artwork,target)), [changed, session, draft, observed, artwork, target])
  useEffect(() => {
    if (!switching) {
      setBlocked(false)
      return
    }
    if (busy || session.signal.aborted) return
    let active = true
    void session.verifyOwner().then(() => {
      if (!active || session.signal.aborted) return
      if (preserve()) advance()
      else setBlocked(true)
    }).catch(() => { if (active && !session.signal.aborted) setBlocked(true) })
    return () => { active = false }
  }, [switching, advance, session, busy, preserve, attempt])

  // A full document navigation skips the React route change. Capture before
  // the account boundary unmounts on pagehide. Never save after sign-out.
  useEffect(() => {
    if (!changed || session.signal.aborted) return
    const warn = (event: BeforeUnloadEvent) => {
      if (session.signal.aborted || preserve()) return
      event.preventDefault()
      event.returnValue = true
    }
    const leave = () => { if (!session.signal.aborted) preserve() }
    window.addEventListener('beforeunload',warn)
    window.addEventListener('pagehide',leave,true)
    return () => {
      window.removeEventListener('beforeunload',warn)
      window.removeEventListener('pagehide',leave,true)
    }
  }, [preserve, changed, session])

  return { blocked, retry: () => { setBlocked(false); setAttempt(n => n + 1) } }
}
