"use client"

import { useState } from "react"
import Link from "next/link"
import { TemplatesLayout } from "@/components/templates/templates-layout"
import { galleryIdeas, TemplateGrid } from "@/components/templates/template-grid"
import { TemplateSearch } from "@/components/templates/template-search"
import { TemplateFilters, type FilterOption, type SortOption } from "@/components/templates/template-filters"
import { CategoryAccordion } from "@/components/templates/category-accordion"
import { CatalogNotice } from "@/components/templates/catalog-notice"
import { templatesData, type TemplateCategory } from "@/data/templates-data"

const types = Array.from(new Set(galleryIdeas.map(idea => idea.type))).sort()

function includesCategory(group: TemplateCategory, id: string) {
  return group.id === id || group.subcategories?.some(sub => sub.id === id)
}

export default function TemplatesPage() {
  const [selectedCategory, setSelectedCategory] = useState("all")
  const [searchQuery, setSearchQuery] = useState("")
  const [sortBy, setSortBy] = useState<SortOption>("alphabetical")
  const [filterBy, setFilterBy] = useState<FilterOption>("all")

  const [marked, setMarked] = useState<string[]>([])
  const [markedOnly, setMarkedOnly] = useState(false)

  function mark(id: string) {
    setMarked(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id])
  }

  const query = searchQuery.trim().toLowerCase()
  const matches = galleryIdeas.filter(idea => {
    if (markedOnly && !marked.includes(idea.id)) return false
    if (filterBy !== "all" && idea.type !== filterBy) return false
    const group = templatesData.categories.find(item => includesCategory(item, idea.category))
    const sub = group?.subcategories?.find(item => item.id === idea.category)
    return [idea.name, idea.type, idea.summary, idea.detail, group?.name, sub?.name, ...idea.tags]
      .some(value => value?.toLowerCase().includes(query))
  })

  // Source totals describe a larger collection. Count each matching idea once,
  // even when browsing all of a parent category's subcategories together.
  const categories = templatesData.categories.map(group => ({
    ...group,
    templateCount: matches.filter(idea => includesCategory(group, idea.category)).length,
    subcategories: group.subcategories?.filter(sub => galleryIdeas.some(idea => idea.category === sub.id)).map(sub => ({
      ...sub, templateCount: matches.filter(idea => idea.category === sub.id).length,
    })),
  }))
  const parent = categories.find(group => group.id === selectedCategory)
  const selection = parent ?? categories.flatMap(group => group.subcategories ?? []).find(sub => sub.id === selectedCategory)
  const ideas = matches.filter(idea => selectedCategory === "all" ||
    (parent ? includesCategory(parent, idea.category) : idea.category === selectedCategory))
  ideas.sort((a, b) => (sortBy === "reverse" ? -1 : 1) * a.name.localeCompare(b.name, "en"))

  function clearFilters() {
    setSelectedCategory("all")
    setSearchQuery("")
    setFilterBy("all")
    setMarkedOnly(false)
    document.getElementById("gallery-search")?.focus()
  }

  return (
    <div className="min-h-screen bg-gray-50 px-4 py-8 dark:bg-gray-900 lg:px-8">
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="space-y-2">
          <h1 className="text-3xl font-bold tracking-tight">Letter and postcard ideas</h1>
          <p>Browse writing tips for your campaign. These examples have no artwork to edit or print.</p>
          <CatalogNotice />
          <p className="text-sm">
            Have a design saved in this browser?{" "}
            <Link href="/design/customize" prefetch={false} className="font-medium underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring">
              Open the designer
            </Link>
          </p>
        </div>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="w-full max-w-md"><TemplateSearch searchQuery={searchQuery} onSearchChange={setSearchQuery} /></div>
          <TemplateFilters sortBy={sortBy} filterBy={filterBy} types={types} onSortChange={setSortBy} onFilterChange={setFilterBy} />
        </div>
        <TemplatesLayout
          sidebar={<CategoryAccordion categories={categories} total={matches.length} selectedCategory={selectedCategory}
            onCategorySelect={setSelectedCategory} />}
          main={<TemplateGrid ideas={ideas} selection={selection?.name ?? ""} onClear={clearFilters}
            marked={marked} markedOnly={markedOnly} onMark={mark} onToggleMarked={() => setMarkedOnly(current => !current)}
            filtered={Boolean(searchQuery) || selectedCategory !== "all" || filterBy !== "all"} />}
        />
      </div>
    </div>
  )
}
