"use client"

import { useRef } from "react"
import { Input } from "@/components/ui/input"
import { Search, X } from "lucide-react"
import { Button } from "@/components/ui/button"

interface TemplateSearchProps {
  searchQuery: string
  onSearchChange: (query: string) => void
}

export function TemplateSearch({ searchQuery, onSearchChange }: TemplateSearchProps) {
  const input = useRef<HTMLInputElement>(null)
  const handleClear = () => {
    onSearchChange("")
    input.current?.focus()
  }

  return (
    <div className="relative">
      <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        role="searchbox"
        type="text"
        id="gallery-search"
        ref={input}
        placeholder="Search design ideas"
        value={searchQuery}
        onChange={(e) => onSearchChange(e.target.value)}
        className="pl-10 pr-10 h-10 border-gray-300 focus:border-yellow-500 focus:ring-yellow-500"
        aria-label="Search design ideas"
      />
      {searchQuery && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="absolute right-1 top-1/2 transform -translate-y-1/2 h-8 w-8 p-0 hover:bg-transparent"
          onClick={handleClear}
          aria-label="Clear search"
        >
          <X className="h-4 w-4 text-gray-400" />
        </Button>
      )}
    </div>
  )
}
