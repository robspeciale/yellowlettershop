"use client"

import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Plus } from "lucide-react"

interface TagsDropdownProps {
  listId: string
  currentTags: { id: string; name: string }[]
  availableTags: { id: string; name: string }[]
  onAddTag: (tagId: string) => void
}

export function TagsDropdown({ currentTags, availableTags, onAddTag }: TagsDropdownProps) {
  // Only existing tags can be assigned. A locally generated id is not a saved tag.
  const choices = availableTags.filter(tag => tag.id && !currentTags.some(current => current.id === tag.id))
  if (choices.length === 0) return null
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" size="icon" title="Add tag" className="h-6 w-6 rounded-full">
          <Plus className="h-3 w-3" />
          <span className="sr-only">Add tag</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        {choices.map(tag => (
          <DropdownMenuItem key={tag.id} onSelect={() => onAddTag(tag.id)}>
            {tag.name}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
