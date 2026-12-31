"use client"

import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandSeparator,
} from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Plus, Check } from 'lucide-react'

export interface BulkActionTag {
  id: string
  name: string
  description?: string
  category: string
  color: string
  visibility: 'public' | 'private' | 'system'
  sort_order: number
  user_id: string
  team_id?: string
  is_system: boolean
  metadata?: Record<string, unknown>
  created_at: string
  updated_at: string
  count: number
}

interface BulkTagSelectorProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  newTagName: string
  onNameChange: (name: string) => void
  selectedTags: string[]
  availableTags: BulkActionTag[]
  isLoading: boolean
  onSelect: (name: string) => void
  onCreate: () => void
}

export function BulkTagSelector({
  open, onOpenChange, newTagName, onNameChange, selectedTags,
  availableTags, isLoading, onSelect, onCreate,
}: BulkTagSelectorProps) {
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <Button variant="outline" className="w-full justify-start">
          <Plus className="mr-2 h-4 w-4" />
          Add tags...
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[400px] p-0" align="start">
        <Command>
          <CommandInput
            placeholder="Search tags or create new..."
            value={newTagName}
            onValueChange={onNameChange}
          />
          <CommandEmpty>
            {newTagName.trim() ? (
              <div className="p-2">
                <Button
                  variant="ghost"
                  className="w-full justify-start"
                  onClick={onCreate}
                >
                  <Plus className="mr-2 h-4 w-4" />
                  Create &quot;{newTagName.trim()}&quot;
                </Button>
              </div>
            ) : (
              <p className="text-center text-sm text-muted-foreground py-4">
                {isLoading ? 'Loading tags...' : 'No tags found'}
              </p>
            )}
          </CommandEmpty>
          {!isLoading && availableTags.length > 0 && (
            <>
              <CommandGroup heading="Available Tags">
                {availableTags
                  .filter(tag =>
                    !selectedTags.includes(tag.name) &&
                    (newTagName === '' || tag.name.toLowerCase().includes(newTagName.toLowerCase()))
                  )
                  .map(tag => (
                    <CommandItem
                      key={tag.id}
                      onSelect={() => onSelect(tag.name)}
                      className="flex items-center justify-between"
                    >
                      <div className="flex items-center gap-2">
                        <div
                          className="w-3 h-3 rounded-full border"
                          style={{ backgroundColor: tag.color }}
                        />
                        <span>{tag.name}</span>
                        <div className="flex items-center gap-1">
                          <Badge variant="outline" className="text-xs">
                            {tag.category}
                          </Badge>
                          {tag.count > 0 && (
                            <Badge variant="secondary" className="text-xs">
                              {tag.count}
                            </Badge>
                          )}
                        </div>
                      </div>
                      <Check className="h-4 w-4 opacity-0" />
                    </CommandItem>
                  ))}
              </CommandGroup>
              {newTagName.trim() && !availableTags.some(tag =>
                tag.name.toLowerCase() === newTagName.toLowerCase()
              ) && (
                <>
                  <CommandSeparator />
                  <CommandGroup>
                    <CommandItem onSelect={onCreate}>
                      <Plus className="mr-2 h-4 w-4" />
                      Create &quot;{newTagName.trim()}&quot;
                    </CommandItem>
                  </CommandGroup>
                </>
              )}
            </>
          )}
        </Command>
      </PopoverContent>
    </Popover>
  )
}
