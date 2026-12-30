'use client'

import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { libraryFile, sameFile, type FileChange, type LibraryFile } from '@/lib/assets/library-contract'
import { createTag, labelKey, tagList, type PersonalTag } from '@/lib/tags/contract'

type Props = {
  files: LibraryFile[]
  allFiles: LibraryFile[]
  tags: PersonalTag[]
  busy: boolean
  draft?: string
  remember?: (value: string) => void
  onClose: () => void
  onApply: (change: FileChange | { kind: 'create', name: string }) => void
}

type Row = {
  name: string
  tag?: PersonalTag
  ambiguous?: boolean
  count: number
}

function selectedLabels(files: LibraryFile[], allFiles: LibraryFile[], tags: PersonalTag[]) {
  if (!files.length || !Array.isArray(allFiles) || !tagList.safeParse({ tags }).success ||
      !files.every(file => libraryFile.safeParse(file).success && file.user_id === files[0].user_id) ||
      !tags.every(tag => tag.user_id === files[0].user_id)) return null

  // A new name can also link legacy labels on files outside the selection.
  const pending = new Map(files.map(file => [file.id.toLowerCase(), file]))
  if (pending.size !== files.length) return null
  const ids = new Set<string>()
  const outside = new Set<string>()
  for (const file of allFiles) {
    if (!libraryFile.safeParse(file).success || file.user_id !== files[0].user_id) return null
    const id = file.id.toLowerCase()
    if (ids.has(id)) return null
    ids.add(id)
    const selected = pending.get(id)
    if (selected) {
      if (!sameFile(selected, file)) return null
      pending.delete(id)
    } else {
      for (const name of file.tags ?? []) outside.add(labelKey(name))
    }
  }
  if (pending.size) return null

  // Files store labels. A label needs exactly one personal tag before it can be edited.
  const rows = new Map<string, Row>()
  for (const tag of tags) {
    const key = labelKey(tag.name)
    const row = rows.get(key)
    if (row) row.ambiguous = true
    else rows.set(key, { name: tag.name, tag, count: 0 })
  }
  for (const file of files) {
    const seen = new Set<string>()
    for (const name of file.tags ?? []) {
      const key = labelKey(name)
      if (seen.has(key)) continue
      seen.add(key)
      const row = rows.get(key)
      if (row) row.count++
      else rows.set(key, { name, count: 1 })
    }
  }
  return { rows, outside }
}

function quantity(count: number) {
  return `${count} ${count === 1 ? 'file' : 'files'}`
}

type NewTagProps = Pick<Props, 'busy' | 'onApply' | 'draft' | 'remember'> & {
  rows: Map<string, Row>
  outside: Set<string>
}

function NewTag({ rows, outside, busy, onApply, draft, remember }: NewTagProps) {
  const [value, setValue] = useState(draft ?? '')
  const next = createTag.shape.name.safeParse(value)
  const key = labelKey(value)
  const error = rows.has(key) ? 'This name already matches a tag or file label. Choose a different name.'
    : outside.has(key) ? 'This name would also match a file outside your selection. Choose a different name.'
    : value && !next.success ? 'Enter a name with 1 to 50 characters.' : null

  return (
    <form className="grid min-w-0 gap-2" onSubmit={event => {
      event.preventDefault()
      if (!busy && next.success && !error) onApply({ kind: 'create', name: next.data })
    }}>
      <Label htmlFor="new-tag">New tag name</Label>
      <div className="flex min-w-0 flex-col gap-2 sm:flex-row">
        <Input id="new-tag" value={value} required autoComplete="off" disabled={busy}
          className="min-w-0" aria-invalid={!!error} aria-describedby="tag-help"
          onChange={event => {
            setValue(event.target.value)
            remember?.(event.target.value)
          }} />
        <Button type="submit" disabled={busy || !next.success || !!error}>Create and apply</Button>
      </div>
      <p id="tag-help" aria-live="polite" className="text-sm text-muted-foreground">
        {error ?? 'Creates one personal tag for all selected files. Commas stay in the name.'}
      </p>
    </form>
  )
}

export function TagsModal({ files, allFiles, tags, busy, onClose, onApply, draft, remember }: Props) {
  const labels = useMemo(() => selectedLabels(files, allFiles, tags), [files, allFiles, tags])
  const total = files.length
  return (
    <Dialog open onOpenChange={open => { if (!open && !busy) onClose() }}>
      <DialogContent aria-busy={busy}
        className="max-h-[90dvh] max-w-[min(36rem,calc(100vw-2rem))] overflow-y-auto aria-busy:[&>button]:hidden">
        <DialogHeader className="pr-6 text-left">
          <DialogTitle>Manage tags</DialogTitle>
          <DialogDescription>
            {labels ? `${quantity(total)} selected. Each action saves one tag change.`
              : 'Could not verify the files and tags together. Reload your library before editing.'}
          </DialogDescription>
        </DialogHeader>
        {busy && <p role="status" className="text-sm">Checking tag changes…</p>}
        {labels && (
          <>
            <NewTag key={files[0].user_id + files.map(file => file.id + file.updated_at).join(',')}
              {...labels} busy={busy} onApply={onApply} draft={draft} remember={remember} />
            {labels.rows.size ? (
              <ul className="min-w-0 divide-y border-t">
                {Array.from(labels.rows, ([key, { name, tag, ambiguous, count }]) => (
                  <li key={key} className="flex flex-wrap items-center justify-between gap-2 py-3 last:pb-0">
                    <div className="min-w-0 flex-1 basis-28 text-sm">
                      <p className="whitespace-pre-wrap font-medium [overflow-wrap:anywhere]">{name}</p>
                      <p className="text-muted-foreground">{count} of {quantity(total)}</p>
                    </div>
                    {!tag || ambiguous ? (
                      <p className="text-sm text-muted-foreground">
                        {ambiguous ? 'Multiple tags match this name.' : 'No verified tag for this label.'}
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {count < total && (
                          <Button type="button" size="sm" variant="outline" disabled={busy}
                            aria-label={`Add ${name} to ${quantity(total - count)}`}
                            onClick={() => onApply({ kind: 'add', id: tag.id, name })}>
                            Add to {quantity(total - count)}
                          </Button>
                        )}
                        {count > 0 && (
                          <Button type="button" size="sm" variant="outline" disabled={busy}
                            aria-label={`Remove ${name} from ${quantity(count)}`}
                            onClick={() => onApply({ kind: 'remove', id: tag.id, name })}>
                            Remove from {quantity(count)}
                          </Button>
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-muted-foreground">No personal tags yet.</p>}
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
