"use client"

import { useId, useState } from "react"
import { ChevronDown, ChevronUp } from "lucide-react"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import type { TemplateCategory } from "@/data/templates-data"

interface CategoryAccordionProps {
  categories: TemplateCategory[]
  selectedCategory: string
  total: number
  onCategorySelect: (categoryId: string) => void
}

export function CategoryAccordion({ categories, selectedCategory, total, onCategorySelect }: CategoryAccordionProps) {
  const [open, setOpen] = useState(false)
  const controlId = useId()
  const Chevron = open ? ChevronUp : ChevronDown

  function choice(id: string, name: string, count: number) {
    const active = selectedCategory === id
    return (
      <Button key={id} type="button" variant={active ? "secondary" : "ghost"}
        className="h-auto min-h-10 w-full justify-between whitespace-normal px-3 py-2 text-left aria-pressed:bg-yellow-100 aria-pressed:text-yellow-900"
        onClick={() => onCategorySelect(id)} aria-pressed={active}>
        <span>{name}</span>
        <span className="shrink-0 text-xs tabular-nums">{count}</span>
      </Button>
    )
  }

  return (
    <Card>
      <CardHeader className="p-2 lg:px-4 lg:py-3">
        <CardTitle role="heading" aria-level={2} className="hidden text-lg lg:block">Categories</CardTitle>
        <Button type="button" variant="ghost" className="justify-between lg:hidden"
          aria-expanded={open} aria-controls={controlId} onClick={() => setOpen(current => !current)}>
          Categories <Chevron aria-hidden="true" />
        </Button>
      </CardHeader>
      <CardContent id={controlId} className={open ? "px-2 pb-2" : "hidden px-2 pb-2 lg:block"}>
        {choice("all", "All ideas", total)}
        <Accordion type="multiple" defaultValue={["real-estate"]}>
          {categories.map(category => (
            <AccordionItem key={category.id} value={category.id} className="last:border-0">
              <AccordionTrigger className="min-w-0 gap-2 rounded-md px-3 py-3 text-left text-sm focus-visible:ring-2 focus-visible:ring-ring">
                <span className="flex-1">{category.name}</span>
                <span className="text-xs tabular-nums">{category.templateCount}</span>
              </AccordionTrigger>
              <AccordionContent className="pb-1 pl-2">
                {choice(category.id, "All " + category.name, category.templateCount)}
                {category.subcategories?.map(sub => choice(sub.id, sub.name, sub.templateCount))}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </CardContent>
    </Card>
  )
}
