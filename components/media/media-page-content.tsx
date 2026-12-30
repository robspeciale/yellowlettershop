'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { RefreshCw } from 'lucide-react'
import { usePrivateAccount } from '@/components/auth/private-account'
import { Button } from '@/components/ui/button'
import { fileOperation, readFiles, readLabels } from '@/lib/assets/library-client'
import { editSelection, type EditProgress, type LibraryChange } from '@/lib/assets/library-edits-client'
import { sameFile, type LibraryFile } from '@/lib/assets/library-contract'
import { byteCount, initialFilter, matchingFiles, type LibraryFilter } from '@/lib/assets/library-filter'
import type { PersonalTag } from '@/lib/tags/contract'
import type { ArtworkTransfers } from '@/lib/assets/artwork-client'
import { PrivateUpload } from './private-upload'
import { LibraryDetails } from './library-details'
import { LibraryFilters } from './library-filters'
import { PersonalFiles } from './personal-files'
import { TagsModal } from './tags-modal'

type Editor = { draft?: string } & ({ kind: 'details', file: LibraryFile } | { kind: 'tags', files: LibraryFile[] })
type RequestState = { saving: boolean, review: boolean, active?: AbortController, previous?: Directory }
type Directory = { files: LibraryFile[], tags: PersonalTag[] | null }
type ReadState = 'loading' | 'failed' | 'review'
const quantity = (count: number) => count === 1 ? '1 file' : count + ' files'

function outcome(progress: EditProgress, verified: boolean) {
  const creation = progress.creation === 'confirmed' ? 'The tag was created. ' :
    progress.creation === 'uncertain' ? 'Tag creation could not be confirmed. ' : ''
  if (!verified) {
    return creation + 'Check the saved files before making another change. ' +
      'Confirmed ' + progress.saved + ', unchanged ' + progress.unchanged +
      ', unconfirmed ' + progress.uncertain + ', not attempted ' + progress.remaining + '. No changes will be retried.'
  }
  return creation + quantity(progress.saved) + ' updated.' +
    (progress.unchanged ? ' ' + quantity(progress.unchanged) + ' already matched.' : '')
}

export default function MediaPageContent({ transfers }: { transfers?: ArtworkTransfers }) {
  const [uploading, setUploading] = useState(false)
  const session = usePrivateAccount()
  const [directory, setDirectory] = useState<ReadState | Directory>('loading')
  const [grid, setGrid] = useState(true)
  const [filters, setFilters] = useState(initialFilter)
  const [pageSize, setPageSize] = useState(24)
  const [page, setPage] = useState(1)
  const [selected, select] = useState<Set<string>>(new Set())
  const [editor, setEditor] = useState<Editor | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const request = useRef<RequestState>({ saving: false, review: false }).current
  const files = typeof directory !== 'string' ? directory.files : null
  const tags = typeof directory !== 'string' ? directory.tags : null
  const matches = useMemo(() => files ? matchingFiles(files, filters) : [], [files, filters])
  const chosen = matches.filter(file => selected.has(file.id))
  const pages = Math.ceil(matches.length / pageSize)
  const number = Math.min(page, Math.max(1, pages))
  const offset = (number - 1) * pageSize
  const visible = matches.slice(offset, offset + pageSize)
  const all = chosen.length > 0 && chosen.length === matches.length

  function changeFilters(next: LibraryFilter) {
    setFilters(next)
    setPage(1)
    select(new Set())
    setEditor(null)
  }

  const reload = useCallback(async (resume = false) => {
    if (session.signal.aborted || request.saving || (resume && request.review)) return
    request.active?.abort()
    const controller = new AbortController()
    request.active = controller
    const account = { ...session, signal: controller.signal }
    setDirectory('loading')
    if (!resume) {
      changeFilters(initialFilter)
      setMessage('')
    }
    try {
      const [current, labels] = await Promise.all([readFiles(account), readLabels(account).catch(() => null)])
      await fileOperation(account, signal => account.token(signal))
      if (controller.signal.aborted || session.signal.aborted) return
      const prior = request.previous
      if (resume && prior) {
        const byId = new Map(current.map(file => [file.id, file]))
        const unchanged = (file: LibraryFile) => {
          const found = byId.get(file.id)
          return found && sameFile(found, file)
        }
        const tagsCurrent = JSON.stringify(prior.tags) === JSON.stringify(labels)
        if (!tagsCurrent || prior.files.length !== current.length || !prior.files.every(unchanged)) {
          setMessage('The library changed. Review the current files before editing.')
          select(new Set())
          setEditor(active => {
            if (!active) return null
            if (active.kind === 'details') return unchanged(active.file) ? active : null
            return tagsCurrent && labels && active.files.every(unchanged) ? active : null
          })
          setFilters(initialFilter)
          setPage(1)
        }
      }
      if (request.review) setMessage('Check the current files before editing. The previous changes were not retried.')
      request.review = false
      request.previous = { files: current, tags: labels }
      setDirectory(request.previous)
    } catch {
      if (!controller.signal.aborted && !session.signal.aborted) {
        setDirectory('failed')
        setEditor(null)
        select(new Set())
      }
    }
  }, [request, session])

  useEffect(() => {
    const stop = () => request.active?.abort()
    function refresh() {
      if (session.signal.aborted) return
      if (!document.hidden) return void reload(true)
      stop()
      flushSync(() => {
        if (request.saving) {
          request.review = true
          request.saving = false
          setBusy(false)
          setEditor(null)
          select(new Set())
          setMessage('The save was interrupted. Check your files before making another change.')
        }
        setDirectory(request.review ? 'review' : 'loading')
      })
    }
    session.signal.addEventListener('abort', stop)
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('focus', refresh)
    void reload()
    return () => {
      stop()
      request.previous = undefined
      session.signal.removeEventListener('abort', stop)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [reload, request, session])

  async function save(change: LibraryChange) {
    if (!editor || request.saving || request.review || session.signal.aborted) return
    request.active?.abort()
    const controller = new AbortController()
    request.active = controller
    request.saving = true
    setBusy(true)
    const selection = editor.kind === 'tags' ? editor.files : [editor.file]
    const result = await editSelection({ ...session, signal: controller.signal }, selection, change)
    if (controller.signal.aborted || session.signal.aborted) return
    request.saving = false
    setBusy(false)
    setEditor(null)
    if (result.verified) {
      request.previous = { files: result.files, tags: result.tags ?? tags }
      setDirectory(request.previous)
      const eligible = new Map(matchingFiles(result.files, filters).map(file => [file.id, file]))
      const edited = new Set(selection.map(file => file.id))
      const retained = chosen.filter(file => {
        const value = eligible.get(file.id)
        return value && (edited.has(file.id) || sameFile(file, value))
      })
      const lost = retained.length !== chosen.length
      select(new Set(lost ? [] : retained.map(file => file.id)))
      setMessage(outcome(result.progress, true) + (lost ? ' Selection cleared. Some files changed or no longer match.' : ''))
    } else {
      request.review = true
      setMessage(result.checking
        ? 'We received the save results but could not verify the current files. Check them before making another change.'
        : outcome(result.progress, false))
      select(new Set())
      setDirectory('review')
    }
  }

  function remember(draft: string) {
    setEditor(active => active ? { ...active, draft } : null)
  }

  function toggle(id: string) {
    select(current => {
      const updated = new Set(current)
      if (updated.has(id)) updated.delete(id)
      else updated.add(id)
      return updated
    })
  }

  return (
    <main className="container mx-auto min-w-0 space-y-5 px-4 py-6 sm:px-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Media library</h1>
          {files && <p className="mt-1 text-sm text-muted-foreground">
            {quantity(files.length)} · {byteCount(files)} · Personal uploads
          </p>}
        </div>
        {directory !== 'loading' && (
          <Button variant="outline" onClick={() => void reload()} disabled={busy || uploading}>
            <RefreshCw className="mr-2 size-4" aria-hidden />
            {directory === 'review' ? 'Check saved files' : 'Reload files'}
          </Button>
        )}
      </header>
      {transfers && <PrivateUpload transfers={transfers} disabled={busy || !files || !!editor}
        uploading={setUploading} saved={() => void reload()} />}
      {directory === 'loading' && <p role="status">Checking your files…</p>}
      {directory === 'failed' && <p role="alert">Could not verify your file list. Reload to try again.</p>}
      {message && <p role={directory === 'review' ? 'alert' : 'status'} className="rounded-md bg-muted p-3 text-sm">
        {message}
      </p>}
      {files && (
        <>
          <p className="max-w-3xl text-sm text-muted-foreground">
            {transfers ? 'You can work with private PNG and JPEG images. Sharing and deletion are paused.'
              : 'You can change names and tags. Uploads, previews, downloads, sharing and deletion are paused ' +
                'while we verify private file access.'}
          </p>
          {!tags && <p role="alert">Could not verify your personal tags. Reload files before changing tags.</p>}
          {!files.length ? <p>No personal files found.</p> : (
            <fieldset disabled={uploading} className="min-w-0 space-y-5">
              <LibraryFilters files={files} filters={filters} change={changeFilters} grid={grid} setGrid={setGrid} />
              {matches.length ? (
                <>
                  <div className="flex flex-wrap items-center gap-3 border-y py-2">
                    <label className="flex min-h-9 items-center gap-2 text-sm">
                      <input type="checkbox" className="size-4 accent-primary" checked={all}
                        onChange={() => select(all ? new Set() : new Set(matches.map(file => file.id)))} />
                      Select all {matches.length} matches
                    </label>
                    {chosen.length > 0 && (
                      <>
                        <span className="text-sm" role="status">{chosen.length} selected across all pages</span>
                        <Button variant="ghost" size="sm" onClick={() => select(new Set())}>Clear selection</Button>
                        <Button size="sm" disabled={!tags} onClick={() => setEditor({ kind: 'tags', files: chosen })}>
                          Manage selected tags
                        </Button>
                      </>
                    )}
                  </div>
                  <PersonalFiles files={visible} grid={grid} selected={selected} change={toggle}
                    details={file => setEditor({ kind: 'details', file })}
                    manage={tags ? file => setEditor({ kind: 'tags', files: [file] }) : undefined} />
                  <nav aria-label="File pages" className="flex flex-wrap items-center gap-3 text-sm">
                    <span>{offset + 1}–{offset + visible.length} of {matches.length}</span>
                    <select className="h-9 rounded-md border bg-background px-2" aria-label="Files per page"
                      value={pageSize} onChange={event => { setPageSize(Number(event.target.value)); setPage(1) }}>
                      {[12, 24, 48, 96].map(value => <option key={value} value={value}>{value} per page</option>)}
                    </select>
                    <Button size="sm" variant="outline" disabled={number <= 1} onClick={() => setPage(number - 1)}>
                      Previous
                    </Button>
                    <span>Page {number} of {pages}</span>
                    <Button size="sm" variant="outline" disabled={number >= pages} onClick={() => setPage(number + 1)}>
                      Next
                    </Button>
                  </nav>
                </>
              ) : <p role="status">No files match your filters.</p>}
            </fieldset>
          )}
          {editor?.kind === 'details' && <LibraryDetails transfers={transfers} file={editor.file} busy={busy} draft={editor.draft} remember={remember}
            onClose={() => setEditor(null)} onRename={name => void save({ kind: 'rename', name })} />}
          {editor?.kind === 'tags' && tags && <TagsModal files={editor.files} allFiles={files} tags={tags} busy={busy}
            draft={editor.draft} remember={remember}
            onClose={() => setEditor(null)} onApply={change => void save(change)} />}
        </>
      )}
    </main>
  )
}
