'use client'

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { usePrivateAccount } from '@/components/auth/private-account'
import { releaseDrag } from '@/components/designer/dnd'
import { frameForOriginal, PlacementHold, type ImageDestination, type Point } from '@/components/designer/image-placement'
import { isDuplicateAssetName } from '@/components/designer/is-duplicate-asset-name'
import type { ArtworkTransfers } from '@/lib/assets/artwork-client'
import type { ArtworkReference } from '@/lib/assets/artwork-reference'
import { supportedArtwork } from '@/lib/assets/artwork-limits'
import { readFiles } from '@/lib/assets/library-client'
import { extension, sameFile, type LibraryFile } from '@/lib/assets/library-contract'
import { UploadHold } from '@/lib/assets/upload-recovery'
import type { DesignerImageAsset, DesignerDocument, DesignerMode, DesignerPage } from '@/types/designer'

// Only the isolated local rehearsal provides a transfer service.
export const DesignerTransfers = createContext<ArtworkTransfers | undefined>(undefined)
const paused = 'Saved images and uploads are paused while we verify private file access.'
const changed = 'The design changed. Select the image again on the intended side.'
const retry = 'Check your library. To recover an interrupted upload, choose the same file and name again in this browser.'

type Target = {
  documentState: DesignerDocument
  activePage: DesignerPage
  selectedElement: string | null
  mode: DesignerMode
  where: ImageDestination
} | null
type Commit = (ref: ArtworkReference, destination: ImageDestination) => void
type Selection = { asset: DesignerImageAsset; center?: Point } | { file: File; name: string }

function reason(error: unknown, upload: boolean) {
  if (error instanceof PlacementHold) {
    if (error.issue === 'background') return 'Keep the mailing area clear. Choose a different side for a full background.'
    return error.issue === 'area' ? 'Place the image on the page and clear of mailing areas.' : changed
  }
  if (error instanceof UploadHold) {
    if (error.reason === 'pending') return 'That name is in use. Choose the saved image or recover the original upload.'
    if (error.reason === 'other') return 'Wait for the other upload to finish, then check your library.'
    if (error.reason === 'invalid') return 'Choose a valid PNG or JPEG up to 10 MB and check its name.'
    return 'This browser cannot confirm the earlier upload. Keep the original file and ask for help.'
  }
  return upload ? retry : 'Could not verify the image. Check the library and select the current file.'
}

export function useDesignerImages(
  target: Target, commit: Commit, working: (busy: boolean) => void, saving: boolean,
) {
  const transfers = useContext(DesignerTransfers)
  const account = usePrivateAccount()
  const active = !!(target && transfers)
  const [files, setFiles] = useState<LibraryFile[] | null>()
  const [message, report] = useState('')
  const request = useRef<AbortController | undefined>(undefined)
  const directory = useRef<AbortController | undefined>(undefined)
  const binding = useMemo(() => ({ account, transfers, target }), [account, transfers, target])
  const latest = useRef(binding)

  const reload = useCallback(async () => {
    if (!active || account.signal.aborted || document.hidden || request.current) return
    directory.current?.abort()
    const controller = new AbortController()
    directory.current = controller
    const { signal } = controller
    setFiles(undefined)
    try {
      const current = await readFiles({ ...account, signal })
      if (!signal.aborted && !account.signal.aborted) setFiles(current)
    } catch {
      if (!signal.aborted && !account.signal.aborted) setFiles(null)
    }
  }, [active, account])

  // A selection made for a previous layer, side or document cannot survive a
  // change of destination, including an undo followed by a redo.
  useLayoutEffect(() => {
    latest.current = binding
    if (request.current) {
      request.current.abort()
      request.current = undefined
      working(false)
      report(changed)
    }
    return () => {
      releaseDrag()
      request.current?.abort()
    }
  }, [binding, working])

  useEffect(() => {
    const stop = () => {
      releaseDrag()
      directory.current?.abort()
      request.current?.abort()
    }
    const visibility = () => {
      if (!document.hidden) return void reload()
      stop()
      if (request.current) report(retry)
      request.current = undefined
      working(false)
      setFiles(undefined)
    }
    account.signal.addEventListener('abort', stop)
    document.addEventListener('visibilitychange', visibility)
    setFiles(undefined)
    void reload()
    return () => {
      stop()
      account.signal.removeEventListener('abort', stop)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [account, reload, working])

  // Only these exact in-memory objects can be picked or dropped.
  const directoryView = useMemo(() => {
    const entries = new Map<DesignerImageAsset, LibraryFile>()
    if (active && binding.target && files) {
      for (const file of files) {
        if (file.file_type !== 'image' || !supportedArtwork(file.mime_type)) continue
        entries.set({ kind: 'private', id: file.id, name: file.filename, size: file.file_size }, file)
      }
    }
    return { entries, images: [...entries.keys()] }
  }, [active, binding, files])

  async function apply(selection: Selection) {
    if (!active || saving || !target || !transfers || !files || document.hidden || request.current ||
        account.signal.aborted || latest.current !== binding) return false
    const controller = new AbortController()
    request.current = controller
    const { signal } = controller
    const owner = { ...account, signal }
    const current = () => {
      signal.throwIfAborted()
      account.signal.throwIfAborted()
      if (document.hidden || latest.current !== binding) throw new PlacementHold('target')
    }
    working(true)
    report('')
    const upload = 'file' in selection
    let uploaded = false
    try {
      let file: LibraryFile
      let result: { artwork: ArtworkReference; issued: number; expiresAt: number }
      let destination = target.where
      if (upload) {
        frameForOriginal(target.documentState, target.activePage, destination)
        const label = selection.name.trim()
        const name = extension(label) ? label : label + extension(selection.file.name)
        if (!label) throw new UploadHold('invalid')
        const saved = await transfers.save(owner, selection.file, name, async checking => {
          const latestFiles = await readFiles({ ...owner, signal: checking })
          current()
          return isDuplicateAssetName(name, [...files, ...latestFiles].map(item => ({ name: item.filename })))
        })
        uploaded = true
        file = saved.file
        result = saved
      } else {
        const entry = directoryView.entries.get(selection.asset)
        if (!entry || (selection.center && destination.kind !== 'insert')) throw new PlacementHold('target')
        if (selection.center) destination = { kind: 'insert', center: selection.center }
        frameForOriginal(target.documentState, target.activePage, destination)
        file = entry
        result = await transfers.read(owner, entry)
      }
      current()
      transfers.check(result)
      const latestFiles = await readFiles(owner)
      current()
      if (!latestFiles.some(item => item.id === file.id && sameFile(item, file))) throw new PlacementHold('target')
      await transfers.verify(owner, [result.artwork])
      current()
      transfers.check(result)
      commit(result.artwork, destination)
      request.current = undefined
      working(false)
      return true
    } catch (error) {
      if (!signal.aborted && !account.signal.aborted) {
        report(uploaded ? 'Image saved. Select it in the library to place it on your design.' : reason(error, upload))
      }
      // Retain a custom name for a retry until a save is confirmed.
      return uploaded
    } finally {
      if (request.current === controller) {
        request.current = undefined
        working(false)
      }
      if (!signal.aborted && !account.signal.aborted) void reload()
    }
  }

  return {
    transfers,
    images: directoryView.images,
    isLoading: active && (saving || files === undefined),
    error: !transfers ? paused : !target ? 'Choose a destination before placing an image.' : files === null ? 'Could not verify your image library.' : null,
    message,
    loadImages: () => { report(''); void reload() },
    uploadImage: (file: File, name: string) => apply({ file, name }),
    chooseImage: (asset: DesignerImageAsset, center?: Point) => { void apply({ asset, center }) },
  }
}
