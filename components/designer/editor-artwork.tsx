'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { usePrivateAccount } from '@/components/auth/private-account'
import { ArtworkDisplay, initial, type Display } from './artwork-display'
import { checkedImage } from '@/components/designer/checked-image'
import { sourceReference } from '@/lib/assets/design-source'
import type { ArtworkTransfers } from '@/lib/assets/artwork-client'
import { loadPageOriginals, pageOriginals } from '@/lib/assets/editor-originals'
import type { DesignElement, DesignerPage, PageBackground } from '@/types/designer'

type Props = {
  page: DesignerPage
  elements: DesignElement[]
  background?: PageBackground
  transfers?: ArtworkTransfers
  children: ReactNode
}
type Frame = {
  page: DesignerPage
  key: string
  display?: Display
  message?: string
  transfers: ArtworkTransfers
  request: AbortSignal
}

// The normal editor has no connected private original reader. Only a
// separate local rehearsal can supply one. Never take this from a draft.
export function EditorArtwork({ page, elements, background, transfers, children }: Props) {
  const session = usePrivateAccount()
  const key = pageOriginals(elements, background)
  const [frame, setFrame] = useState<Frame>()
  const [epoch, restart] = useState(0)

  useEffect(() => {
    setFrame(undefined)
    if (!transfers || !key || session.signal.aborted) return
    let active = true
    const controller = new AbortController()
    const { signal } = controller
    const binding = { page, key, transfers, request: signal }
    function stop() {
      active = false
      controller.abort()
    }
    function hold(message: string) {
      if (!active || signal.aborted) return
      controller.abort()
      setFrame({ ...binding, message })
    }
    function hide() {
      if (!active) return
      controller.abort()
      flushSync(() => setFrame(undefined))
    }
    const check = () => {
      if (!active || document.hidden || session.signal.aborted) return
      hide()
      restart(value => value + 1)
    }
    const visibility = () => document.hidden ? hide() : check()
    session.signal.addEventListener('abort', stop)
    window.addEventListener('pagehide', stop)
    window.addEventListener('focus', check)
    document.addEventListener('visibilitychange', visibility)
    if (!document.hidden) {
      void loadPageOriginals({ ...session, signal }, transfers, key, () =>
        hold('The private image preview expired. Check your images again.')
      ).then(original => {
        if (!active || signal.aborted || session.signal.aborted || document.hidden) return
        const resolve: typeof checkedImage = source => original(source)?.url ?? checkedImage(source)
        const failed = () => hold('A private image could not be displayed. Check your images again.')
        setFrame({ ...binding, display: { resolve, original, failed } })
      }).catch(() => hold('We could not verify every private image on this side. Check your library or replace the image.'))
    }
    return () => {
      stop()
      session.signal.removeEventListener('abort', stop)
      window.removeEventListener('pagehide', stop)
      window.removeEventListener('focus', check)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [epoch, key, page, session, transfers])

  const view = frame && frame.page === page && frame.key === key && frame.transfers === transfers ? frame : undefined
  const display = view?.display && !view.request.aborted && !session.signal.aborted ? view.display : undefined
  const message = key === null ? 'A saved image has a missing or conflicting reference. Remove or replace it.'
    : !transfers ? 'Private image previews are paused. Your saved image references are intact.'
    : view?.message

  const pending: Display = key && !view?.message ? {
    ...initial,
    waiting: input => input && sourceReference(input)
      ? transfers ? 'Checking the original image…' : 'Private image previews are paused.'
      : undefined,
  } : initial

  return (
    <ArtworkDisplay.Provider value={display ?? pending}>
      {key !== '' && !display && (
        <div role={message ? 'alert' : 'status'} className="flex flex-wrap items-center gap-3 px-4 py-2 text-sm">
          <span>{message ?? 'Checking private images on this side…'}</span>
          {view?.message && <button type="button" className="underline" onClick={() => restart(value => value + 1)}>
            Check images again
          </button>}
        </div>
      )}
      {children}
    </ArtworkDisplay.Provider>
  )
}
