'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { LayoutGrid, List, Pencil, Plus, Tag } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { usePrivateAccount } from '@/components/auth/private-account'
import { TAG_CATEGORIES, getCategoryDisplayName } from '@/lib/constants/tag-categories'
import { confirmTag, readDirectory, saveTag } from '@/lib/tags/client'
import { labelKey, type CountedTag, type NewTag, type TagEdit } from '@/lib/tags/contract'
import { filterTags, type TagSort, type Usage } from '@/lib/tags/directory'
import { newDraft, PrivateTagEditor, type TagDraft } from './private-tag-editor'

const pageSize = 12
type View = { type: 'loading' | 'error' } | { type: 'ready'; tags: CountedTag[]; message?: string }
type Change = { input: NewTag | TagEdit; id?: string }

export default function EnhancedTagManagerContent() {
  const session = usePrivateAccount()
  const [view, setView] = useState<View>({ type: 'loading' })
  const [saving, setSaving] = useState(false)
  const active = useRef<AbortController | null>(null)
  const uncertain = useRef(false)
  // Only this mounted, verified account owns the in-memory draft. A hidden
  // editor leaves the DOM. A different login destroys this component.
  const draft = useRef<TagDraft | undefined>(undefined)
  const refresh = useCallback(async (change?: Change) => {
    if (document.hidden || active.current || session.signal.aborted) return
    const request = new AbortController()
    active.current = request
    const current = () => active.current === request && !session.signal.aborted && !document.hidden
    const stop = () => request.abort()
    session.signal.addEventListener('abort', stop, { once: true })
    if (change) {
      draft.current = undefined
      uncertain.current = true
      setSaving(true)
    } else setView({ type: 'loading' })
    const timeout = setTimeout(() => {
      if (!current()) return
      request.abort()
      active.current = null
      setSaving(false)
      setView({ type: 'error' })
    }, 15000)
    try {
      const receipt = change && await saveTag(session, request.signal, change.input, change.id)
      const tags = await readDirectory(session, request.signal)
      if (!current()) return
      if (receipt && !confirmTag(tags, receipt)) throw Error('Check saved tags')
      const stale = draft.current?.tag && !confirmTag(tags, draft.current.tag)
      if (stale) draft.current = undefined
      const message = stale ? 'The tag changed elsewhere. Review the current version before editing again.'
        : receipt ? 'Tag saved.' : uncertain.current
        ? 'The last save was not confirmed. Check the saved tags before making another change.' : undefined
      uncertain.current = false
      setView({ type: 'ready', tags, message })
    } catch {
      if (current()) setView({ type: 'error' })
    } finally {
      clearTimeout(timeout)
      session.signal.removeEventListener('abort', stop)
      if (active.current === request) {
        active.current = null
        if (!session.signal.aborted) setSaving(false)
      }
    }
  }, [session])

  useEffect(() => {
    const cancel = () => {
      active.current?.abort()
      active.current = null
    }
    function visibility() {
      if (!document.hidden) return void refresh()
      cancel()
      flushSync(() => {
        setSaving(false)
        setView({ type: 'loading' })
      })
    }
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('focus', visibility)
    void refresh()
    return () => {
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('focus', visibility)
      cancel()
    }
  }, [refresh])

  if (view.type === 'ready') return <Directory tags={view.tags} message={view.message}
    saving={saving} onChange={refresh} restored={draft.current}
    remember={value => { draft.current = value }} />
  if (view.type === 'loading') return <p role="status">Checking your tags…</p>
  return (
    <div className="space-y-3">
      <p role="alert">{uncertain.current
        ? 'We could not confirm the save. Reload and check your tags before making another change.'
        : 'Your tags are unavailable. Please check again.'}</p>
      <Button variant="outline" onClick={() => void refresh()}>Reload tags</Button>
    </div>
  )
}

function categoryName(value: string | null) {
  if (!value) return 'Uncategorized'
  return TAG_CATEGORIES.some(item => item === value) ? getCategoryDisplayName(value) : value
}

function mediaLabel(tag: CountedTag) {
  if (tag.countStatus === 'ambiguous') return 'Shared name · count unknown'
  if (tag.count === null) return 'Media count unavailable'
  return tag.count + (tag.count === 1 ? ' personal media file' : ' personal media files')
}

const selectStyle = 'h-10 min-w-0 w-full rounded-md border border-input bg-background px-3 text-sm'
type DirectoryProps = {
  tags: CountedTag[]
  message?: string
  saving: boolean
  restored?: TagDraft
  remember: (draft?: TagDraft) => void
  onChange: (change: Change) => Promise<void>
}

function Directory({ tags, saving, message, onChange, restored, remember }: DirectoryProps) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [usage, setUsage] = useState<Usage>('all')
  const [sort, setSort] = useState<TagSort>('name')
  const [layout, setLayout] = useState<'grid' | 'list'>('grid')
  const [page, setPage] = useState(1)
  const [editing, setEditing] = useState(restored)
  const [duplicate, setDuplicate] = useState(false)
  const categories = [...new Set(tags.flatMap(tag => tag.category ? [tag.category] : []))].sort()
  const filtered = filterTags(tags, query, category, usage, sort)
  const last = Math.ceil(filtered.length / pageSize)
  const start = (page - 1) * pageSize
  const rows = filtered.slice(start, start + pageSize)
  const seen = new Set<string>()
  const collisions = new Set<string>()
  for (const tag of tags) {
    const key = labelKey(tag.name)
    if (seen.has(key)) collisions.add(key)
    seen.add(key)
  }

  function reset() {
    setPage(1)
    setCategory('')
    setUsage('all')
    setQuery('')
  }
  function updateDraft(value?: TagDraft) {
    setDuplicate(false)
    setEditing(value)
    remember(value)
  }
  function showEditor(tag: CountedTag | null) {
    updateDraft(newDraft(tag))
  }
  async function save(input: NewTag | TagEdit) {
    if ('name' in input && seen.has(labelKey(input.name))) {
      setDuplicate(true)
      return
    }
    await onChange({ input, id: editing?.tag?.id })
    setEditing(undefined)
    reset()
  }

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <h1 className="text-2xl font-bold tracking-tight">Tag Manager</h1>
          <p className="max-w-xl text-sm text-muted-foreground">
            Organize your personal tags. Counts show personal media files with a matching name.
            These counts exclude mailing lists and recipients.
          </p>
        </div>
        <Button onClick={() => showEditor(null)} disabled={saving}>
          <Plus className="mr-2 h-4 w-4" aria-hidden="true" />Create tag
        </Button>
      </div>
      {message && <p role="status" className="text-sm">{message}</p>}
      {tags.some(tag => tag.countStatus === 'unavailable') && (
        <p role="alert" className="text-sm">We could not verify all media files. Counts are unavailable.</p>
      )}
      {collisions.size > 0 && <p role="alert" className="text-sm">
        Some names match more than one tag. Edits to those tags are paused until the names can be verified.
      </p>}
      {tags.length > 0 && (
        <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-[2fr_1fr_1fr_1fr]">
          <div className="grid min-w-0 gap-1.5">
            <Label htmlFor="tag-find">Search tags</Label>
            <Input id="tag-find" type="search" placeholder="Name, description or category" value={query}
              onChange={event => { setQuery(event.target.value); setPage(1) }} />
          </div>
          <div className="grid min-w-0 gap-1.5">
            <Label htmlFor="tag-group">Category</Label>
            <select id="tag-group" className={selectStyle} value={category}
              onChange={event => { setCategory(event.target.value); setPage(1) }}>
              <option value="">All categories</option>
              {categories.map(name => <option key={name} value={name}>{categoryName(name)}</option>)}
            </select>
          </div>
          <div className="grid min-w-0 gap-1.5">
            <Label htmlFor="tag-usage">Media files</Label>
            <select id="tag-usage" className={selectStyle} value={usage}
              onChange={event => { setUsage(event.target.value as Usage); setPage(1) }}>
              <option value="all">All tags</option>
              <option value="with">Matching files</option>
              <option value="without">No matching files</option>
              <option value="unknown">Count unknown</option>
            </select>
          </div>
          <div className="grid min-w-0 gap-1.5">
            <Label htmlFor="tag-sort">Sort by</Label>
            <select id="tag-sort" className={selectStyle} value={sort}
              onChange={event => { setSort(event.target.value as TagSort); setPage(1) }}>
              <option value="name">Name</option>
              <option value="files">Most files</option>
              <option value="newest">Newest</option>
            </select>
          </div>
        </div>
      )}

      {tags.length === 0 ? (
        <Card>
          <CardContent className="space-y-2 py-8 text-center">
            <Tag aria-hidden="true" className="mx-auto h-6 w-6 text-muted-foreground" />
            <h2 className="font-semibold">No personal tags yet</h2>
            <p className="text-sm text-muted-foreground">Create your first tag to organize your files.</p>
          </CardContent>
        </Card>
      ) : filtered.length === 0 ? (
        <div className="space-y-3">
          <p role="status">No matching tags.</p>
          <Button variant="outline" onClick={reset}>Clear filters</Button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p role="status" className="text-sm text-muted-foreground">
              Showing {start + 1} to {start + rows.length} of {filtered.length} tags
            </p>
            <div className="flex gap-1" role="group" aria-label="Tag layout">
              <Button variant="outline" size="sm" aria-pressed={layout === 'grid'} onClick={() => setLayout('grid')}>
                <LayoutGrid className="mr-1 h-4 w-4" aria-hidden="true" />Grid
              </Button>
              <Button variant="outline" size="sm" aria-pressed={layout === 'list'} onClick={() => setLayout('list')}>
                <List className="mr-1 h-4 w-4" aria-hidden="true" />List
              </Button>
            </div>
          </div>
          <ul className={layout === 'grid' ? 'grid gap-4 md:grid-cols-2 xl:grid-cols-3' : 'space-y-2'}>
            {rows.map(tag => (
              <li key={tag.id} className="min-w-0">
                <Card className="h-full">
                  <CardContent className={layout === 'grid' ? 'flex h-full flex-col gap-3 p-4'
                    : 'flex flex-wrap items-center gap-3 p-4'}>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2">
                        <span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-full border"
                          style={{ backgroundColor: tag.color ?? 'transparent' }} />
                        <h2 className="min-w-0 break-words font-semibold">{tag.name}</h2>
                      </div>
                      <p className="break-words text-xs text-muted-foreground">{categoryName(tag.category)}</p>
                      {tag.description && <p className="break-words text-sm">{tag.description}</p>}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <p className="text-sm text-muted-foreground">{mediaLabel(tag)}</p>
                      <Button size="sm" variant="outline" aria-label={'Edit ' + tag.name}
                        disabled={saving || collisions.has(labelKey(tag.name))} onClick={() => showEditor(tag)}>
                        <Pencil aria-hidden="true" className="mr-1 h-3.5 w-3.5" />Edit
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
          {last > 1 && (
            <nav aria-label="Tag pages" className="flex flex-wrap items-center justify-center gap-3">
              <Button variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
              <span className="text-sm">Page {page} of {last}</span>
              <Button variant="outline" disabled={page >= last} onClick={() => setPage(page + 1)}>Next</Button>
            </nav>
          )}
        </>
      )}
      {editing !== undefined && <PrivateTagEditor draft={editing} update={updateDraft} busy={saving} duplicate={duplicate}
        close={() => updateDraft()} save={save} />}
    </div>
  )
}
