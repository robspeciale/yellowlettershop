"use client"

import { useRef, useState } from "react"
import type { TableDesignElement } from "@/types/designer"
import type { DesignerFont } from "../designer-fonts"
import { gridPath, tableCell, tableShape, tableStyle } from "../table-layout"
import { textMessages } from "../text-review"
import { TextElement } from "./text-element"

interface Props {
  item: TableDesignElement
  fonts: DesignerFont[]
  editing: boolean
  onEdit: () => void
  onFinish?: () => void
  onChange: (value: string[][]) => void
}

type Position = { row: number; col: number; source: string[][] }

export function TableElement({ item, fonts, editing, onEdit, onFinish, onChange }: Props) {
  const [active, setActive] = useState<Position>()
  const returnTo = useRef<string | null>(null)
  if (!tableShape(item)) return <p role="alert" className="p-1 text-sm">{textMessages.table}</p>
  if (![item.width, item.height].every(value => Number.isFinite(value) && value > 0)) {
    return <p role="alert" className="p-1 text-sm">{textMessages.cell}</p>
  }

  const stop = () => {
    setActive(undefined)
    onFinish?.()
  }

  return (
    <div role="table" aria-label={item.name || "Table"} className="relative h-full w-full">
      {item.cells.map((row, r) => {
        const header = item.headerRow && r === 0
        return (
          <div key={r} role="row" className="flex w-full"
            style={{ height: 100 / item.rows + "%", backgroundColor: header ? tableStyle.header : undefined }}>
            {row.map((_, c) => {
              const cell = tableCell(item, r, c)
              const selected = editing && !item.locked && active?.row === r && active.col === c &&
                active.source === item.cells
              const begin = () => {
                if (item.locked || selected) return
                setActive({ row: r, col: c, source: item.cells })
                onEdit()
              }
              const save = (value: string) => {
                if (!selected) return
                const next = item.cells.slice()
                next[r] = row.slice()
                next[r][c] = value
                onChange(next)
              }
              const content = <TextElement item={cell} fonts={fonts} editing={selected}
                onEdit={() => {}} onChange={save} onFinish={stop} />
              return (
                <div key={c} role={header ? "columnheader" : "cell"}
                  className="h-full min-w-0 flex-1 overflow-hidden"
                  onDoubleClick={event => { event.stopPropagation(); begin() }}
                  onKeyDown={event => {
                    if (selected && event.key === "Escape" && !event.nativeEvent.isComposing) {
                      event.preventDefault()
                      event.stopPropagation()
                      returnTo.current = cell.id
                      stop()
                    }
                  }}>
                  {item.locked || selected ? content : (
                    <div role="button" tabIndex={0} ref={node => {
                      if (node && returnTo.current === cell.id) {
                        returnTo.current = null
                        node.focus({ preventScroll: true })
                      }
                    }} aria-label={cell.name + ", " + (cell.content || "blank")}
                      className="h-full w-full focus-visible:outline focus-visible:-outline-offset-2 focus-visible:outline-amber-600"
                      onClick={event => { if (event.detail === 0) begin() }}
                      onKeyDown={event => {
                        // A keyboard user may still have another layer selected.
                        // Do not let a focused cell edit that layer.
                        event.stopPropagation()
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault()
                          begin()
                        }
                      }}>
                      {content}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )
      })}
      <svg aria-hidden="true" width="100%" height="100%" className="pointer-events-none absolute inset-0"
        viewBox={"0 0 " + item.width + " " + item.height} preserveAspectRatio="none">
        <path d={gridPath(item)} fill="none" stroke={tableStyle.grid} />
      </svg>
    </div>
  )
}
