"use client"

import { useId } from "react"
import { Table2 } from "lucide-react"
import { tableShape, tableSize } from "@/components/designer/table-layout"
import { textMessages } from "@/components/designer/text-review"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { InspectorSection } from "@/components/designer/inspector/inspector-section"
import { addColumn, addRow, removeColumn, removeRow, toggleHeader } from "@/components/designer/inspector/table-ops"
import { labelClass } from "@/components/designer/inspector/inspector-styles"
import type { TableDesignElement } from "@/types/designer"

export function TableInspector({
  element,
  onUpdate,
}: {
  element: TableDesignElement
  onUpdate: (updates: Partial<TableDesignElement>) => void
}) {
  const headerId = useId()
  if (!tableShape(element)) return (
    <InspectorSection title="Table" icon={Table2}>
      <p role="alert" className="text-sm">{textMessages.table}</p>
    </InspectorSection>
  )
  const { rows, columns, locked } = element
  return (
    <InspectorSection title="Table" icon={Table2}>
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" size="sm" className="bg-transparent"
          disabled={locked || !tableSize(rows + 1, columns)} onClick={() => onUpdate(addRow(element))}>
          + Row
        </Button>
        <Button type="button" variant="outline" size="sm" className="bg-transparent"
          disabled={locked || rows <= 1} onClick={() => onUpdate(removeRow(element))}>
          − Row
        </Button>
        <Button type="button" variant="outline" size="sm" className="bg-transparent"
          disabled={locked || !tableSize(rows, columns + 1)} onClick={() => onUpdate(addColumn(element))}>
          + Column
        </Button>
        <Button type="button" variant="outline" size="sm" className="bg-transparent"
          disabled={locked || columns <= 1} onClick={() => onUpdate(removeColumn(element))}>
          − Column
        </Button>
      </div>
      <div className="flex items-center justify-between">
        <Label htmlFor={headerId} className={labelClass}>Header row</Label>
        <Switch
          id={headerId} disabled={locked}
          checked={Boolean(element.headerRow)}
          onCheckedChange={() => onUpdate(toggleHeader(element))}
        />
      </div>
      <p className="text-sm text-muted-foreground">
        {locked ? "Unlock the table to edit it." : "Double-click a cell or focus it and press Enter. Press Escape to discard a cell edit."}
      </p>
    </InspectorSection>
  )
}
