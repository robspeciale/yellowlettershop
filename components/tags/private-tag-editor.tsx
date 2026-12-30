'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { TAG_CATEGORIES, getCategoryDisplayName } from '@/lib/constants/tag-categories'
import { createTag, editTag, fields, type PersonalTag, type NewTag, type TagEdit } from '@/lib/tags/contract'

export type TagDraft = {
  tag: PersonalTag | null
  name: string
  description: string
  category: string | null
  color: string | null
  sortOrder: string
}

export function newDraft(tag: PersonalTag | null): TagDraft {
  return {
    tag, name: tag?.name ?? '', description: tag?.description ?? '',
    category: tag ? tag.category : 'custom', color: tag ? tag.color : '#3b82f6',
    sortOrder: String(tag?.sort_order ?? 0),
  }
}

type Props = {
  draft: TagDraft
  update: (draft: TagDraft) => void
  busy: boolean
  duplicate: boolean
  close: () => void
  save: (change: NewTag | TagEdit) => void
}

export function PrivateTagEditor({ draft, update, busy, duplicate, close, save }: Props) {
  const { tag, name, description, category, color, sortOrder } = draft
  const [error, setError] = useState(false)
  const categories = TAG_CATEGORIES.filter(item => item !== 'system')
  const categoryKnown = categories.some(item => item === category)
  return (
    <Dialog open onOpenChange={open => { if (!open && !busy) close() }}>
      <DialogContent className="max-h-[90dvh] max-w-[min(28rem,calc(100vw-2rem))] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{tag ? 'Edit tag' : 'Create tag'}</DialogTitle>
          <DialogDescription>
            {tag ? 'The name stays the same to preserve file and mailing list links.' :
              'This tag belongs to your account. You can edit its details later. The name stays fixed.'}
          </DialogDescription>
        </DialogHeader>
        <form className="grid min-w-0 gap-4" onSubmit={event => {
          event.preventDefault()
          if (busy) return
          const input = { description, category, color, sort_order: Number(sortOrder) }
          const change = tag ? editTag.safeParse({ ...input, expected: fields(tag) })
            : createTag.safeParse({ ...input, name, visibility: 'private' })
          if (!change.success || !sortOrder.trim()) return setError(true)
          save(change.data)
        }}>
          <fieldset className="grid min-w-0 gap-3" disabled={busy}>
            <div className="grid gap-1.5">
              <Label htmlFor="tag-name">Name</Label>
              <Input id="tag-name" value={name} maxLength={50} required readOnly={!!tag}
                onChange={event => update({ ...draft, name: event.target.value })} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="tag-description">Description</Label>
              <Textarea id="tag-description" value={description} onChange={event => update({ ...draft, description: event.target.value })} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="tag-category">Category</Label>
              <select id="tag-category" value={category ?? ''}
                className="h-10 rounded-md border border-input bg-background px-3 text-sm"
                onChange={event => update({ ...draft, category: event.target.value || null })}>
                {!categoryKnown && <option value={category ?? ''}>{category || 'Uncategorized'}</option>}
                {categories.map(item => <option key={item} value={item}>{getCategoryDisplayName(item)}</option>)}
              </select>
            </div>
            <div className="flex flex-wrap gap-4">
              <div className="grid gap-1.5">
                <Label htmlFor="tag-color">Color</Label>
                {color === null
                  ? <Button id="tag-color" type="button" variant="outline"
                    onClick={() => update({ ...draft, color: '#3b82f6' })}>Add color</Button>
                  : <Input id="tag-color" type="color" value={color} className="w-20 p-1"
                    onChange={event => update({ ...draft, color: event.target.value })} />}
              </div>
              <div className="grid min-w-0 flex-1 gap-1.5">
                <Label htmlFor="tag-position">Sort order (0–999)</Label>
                <Input id="tag-position" type="number" value={sortOrder} min={0} max={999} required
                  onChange={event => update({ ...draft, sortOrder: event.target.value })} />
              </div>
            </div>
          </fieldset>
          {duplicate && <p role="alert" className="text-sm">You already have a tag with that name.</p>}
          {error && <p role="alert" className="text-sm">Check the name, category, color and sort order.</p>}
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={close}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? 'Checking save…' : 'Save tag'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
