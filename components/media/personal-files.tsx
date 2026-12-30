'use client'

import { FileImage, FileText, Tag } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { LibraryFile } from '@/lib/assets/library-contract'
import { byteCount, fileLabels } from '@/lib/assets/library-filter'
import { cn } from '@/lib/utils'

type Props = {
  files: LibraryFile[]
  grid: boolean
  selected: Set<string>
  change: (id: string) => void
  details: (file: LibraryFile) => void
  manage?: (file: LibraryFile) => void
}

export function PersonalFiles({ files, grid, selected, change, details, manage }: Props) {
  return (
    <ul aria-label="Personal files" className={grid
      ? 'grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4' : 'divide-y rounded-lg border'}>
      {files.map(file => {
        const labels = fileLabels([file])
        const Icon = file.file_type === 'image' ? FileImage : FileText
        return (
          <li key={file.id} className={cn(
            'flex min-w-0 gap-3 p-4',
            grid ? 'flex-col rounded-lg border' : 'flex-wrap items-center',
            selected.has(file.id) && 'border-primary bg-muted/70',
          )}>
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <label className="flex min-h-8 min-w-6 items-center">
                <input type="checkbox" aria-label={'Select ' + file.filename} className="size-4 accent-primary"
                  checked={selected.has(file.id)} onChange={() => change(file.id)} />
              </label>
              <div className="min-w-0 space-y-1">
                <button type="button" onClick={() => details(file)} aria-label={'Details for ' + file.filename}
                  className="min-h-8 text-left font-medium text-primary underline-offset-4 [overflow-wrap:anywhere] hover:underline">
                  {file.filename}
                </button>
                <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
                  <Icon className="mr-1 inline size-4" aria-hidden />{file.file_type} · {byteCount([file])}
                </p>
                <time className="block text-sm text-muted-foreground" dateTime={file.created_at}>
                  {new Date(file.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                </time>
              </div>
            </div>
            {labels.length > 0 && (
              <ul aria-label={'Tags for ' + file.filename}
                className={cn('flex min-w-0 flex-wrap gap-1', !grid && 'basis-full pl-9 sm:flex-1 sm:pl-0')}>
                {labels.map(([key, name]) =>
                  <li key={key} className="rounded-md bg-muted px-2 py-1 text-sm [overflow-wrap:anywhere]">{name}</li>)}
              </ul>
            )}
            <Button type="button" size="sm" variant="outline" disabled={!manage}
              aria-label={'Manage tags for ' + file.filename} onClick={() => manage?.(file)}>
              <Tag className="mr-2 size-4" aria-hidden />Tags
            </Button>
          </li>
        )
      })}
    </ul>
  )
}
