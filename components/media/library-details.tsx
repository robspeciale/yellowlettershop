'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { extension, fileName, type LibraryFile } from '@/lib/assets/library-contract'
import type { ArtworkTransfers } from '@/lib/assets/artwork-client'
import { supportedArtwork } from '@/lib/assets/artwork-limits'
import { PrivateFile } from './private-file'
import { validateFilename } from '@/lib/utils/filename'

type Props = {
  file: LibraryFile
  transfers?: ArtworkTransfers
  busy: boolean
  draft?: string
  remember?: (value: string) => void
  onClose: () => void
  onRename: (name: string) => void
}

function RenameForm({ file, busy, onClose, onRename, draft, remember }: Props) {
  const [name, setName] = useState(draft ?? file.filename)
  const original = extension(file.filename)
  const next = fileName.safeParse(name)
  const error = !next.success
    ? validateFilename(name.trim()) ?? 'Avoid special characters such as / or ? and a period at the end.'
    : extension(next.data) !== original
      ? original ? `Keep the original ${original} extension.` : 'Keep this file without an extension.'
      : null
  const canSave = !busy && name !== file.filename && next.success && !error && next.data !== file.filename

  return (
    <form className="grid min-w-0 gap-4" onSubmit={event => {
      event.preventDefault()
      if (canSave) onRename(next.data)
    }}>
      <div className="grid min-w-0 gap-2">
        <Label htmlFor="file-name">File name</Label>
        <Input id="file-name" value={name} disabled={busy} required autoComplete="off"
          aria-invalid={!!error} aria-describedby="file-name-help"
          onChange={event => {
            setName(event.target.value)
            remember?.(event.target.value)
          }} />
        <p id="file-name-help" aria-live="polite" className="text-sm text-muted-foreground">
          {error ?? (original ? `Include the original ${original} extension.` : 'Use a name without an extension.')}
        </p>
      </div>
      <DialogFooter className="gap-2">
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={!canSave}>{busy ? 'Checking save…' : 'Save name'}</Button>
      </DialogFooter>
    </form>
  )
}

export function LibraryDetails(props: Props) {
  const { file, busy, onClose } = props
  return (
    <Dialog open onOpenChange={open => { if (!open && !busy) onClose() }}>
      <DialogContent aria-busy={busy}
        className="max-h-[90dvh] max-w-[min(30rem,calc(100vw-2rem))] overflow-y-auto [overflow-wrap:anywhere] aria-busy:[&>button]:hidden">
        <DialogHeader className="min-w-0 pr-6 text-left">
          <DialogTitle>File details</DialogTitle>
          <DialogDescription className="whitespace-pre-wrap">{file.filename}</DialogDescription>
        </DialogHeader>
        <dl className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 border-y py-4 text-sm">
          <dt className="text-muted-foreground">Type</dt>
          <dd>{file.file_type} ({file.mime_type})</dd>
          <dt className="text-muted-foreground">Size</dt>
          <dd>{file.file_size.toLocaleString('en-US')} {file.file_size === 1 ? 'byte' : 'bytes'}</dd>
          <dt className="text-muted-foreground">Added</dt>
          <dd><time dateTime={file.created_at}>{new Date(file.created_at).toLocaleString()}</time></dd>
          <dt className="text-muted-foreground">Updated</dt>
          <dd><time dateTime={file.updated_at}>{new Date(file.updated_at).toLocaleString()}</time></dd>
          <dt className="text-muted-foreground">Tags</dt>
          <dd>{file.tags?.length ? (
            <ul className="flex flex-wrap gap-1">
              {file.tags.map((tag, index) => (
                <li key={index} className="min-w-0 whitespace-pre-wrap rounded-md bg-muted px-2 py-1">{tag}</li>
              ))}
            </ul>
          ) : 'No tags'}</dd>
        </dl>
        {!busy && props.transfers && file.file_type === 'image' && supportedArtwork(file.mime_type) &&
          <PrivateFile key={'image-' + file.user_id + file.id + file.updated_at} file={file} transfers={props.transfers} />}
        <RenameForm key={file.user_id + file.id + file.updated_at} {...props} />
      </DialogContent>
    </Dialog>
  )
}
