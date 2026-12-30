"use client"

import { useEffect, useRef } from "react"
import type { TextDesignElement } from "@/types/designer"
import { getFontFamily, type DesignerFont } from "../designer-fonts"
import { layoutText } from "../text-layout"
import { TextReview } from "../text-review"

interface Props {
  item: TextDesignElement
  fonts: DesignerFont[]
  editing: boolean
  pilot?: boolean
  onEdit: () => void
  onFinish?: () => void
  onChange: (value: string) => void
}

// A draft must remain editable even if it cannot become a proof. Keep
// merge fields literal until a recipient and sender have been selected.
function printLines(item: TextDesignElement) {
  if (typeof item.content !== "string" || /[{}]/.test(item.content)) return
  try {
    return layoutText(item, item.content).lines
  } catch (error) {
    if (!(error instanceof TextReview)) throw error
  }
}

export function TextElement({ item, fonts, editing, pilot, onEdit, onChange, onFinish }: Props) {
  const input = useRef<HTMLTextAreaElement>(null)
  const active = editing && !item.locked
  const content = typeof item.content === "string" ? item.content : ""
  useEffect(() => {
    if (active) input.current?.focus({ preventScroll: true })
  }, [active])
  const lines = active || pilot ? undefined : printLines(item)
  const color = item.color ?? "#111827"
  const font = {
    fontFamily: getFontFamily(item.fontFamily, fonts), fontWeight: item.fontWeight,
    fontStyle: item.fontStyle ?? "normal", fontSize: item.fontSize,
  }
  if (lines) return (
    <svg width="100%" height="100%" xmlns="http://www.w3.org/2000/svg" role="img" aria-label={content}
      style={{ ...font, whiteSpace: "pre", fontKerning: "none" }} onDoubleClick={onEdit}>
      {lines.map((line, i) => line.copy && <text key={i}
        x={line.x} y={line.baseline} textLength={line.width} lengthAdjust="spacingAndGlyphs" fill={color}>
        {line.copy}
      </text>)}
    </svg>
  )
  const style = {
    ...font, color, lineHeight: item.lineHeight ?? 1.2, textAlign: item.textAlign ?? "left",
    textDecoration: item.textDecoration ?? "none",
    letterSpacing: item.letterSpacing != null ? `${item.letterSpacing}px` : undefined,
  } as const
  // A textarea accepts only literal text. Pasting styled text, links or
  // image markup must never introduce new nodes into the private canvas.
  if (active) return (
    <textarea key={item.id} ref={input} defaultValue={content} style={style}
      aria-label={item.name || "Text"} autoComplete="off"
      className="h-full w-full resize-none whitespace-pre-wrap break-words border-0 bg-transparent p-1"
      onBlur={event => {
        const value = event.currentTarget.value
        if (value !== content) onChange(value)
        onFinish?.()
      }}
    />
  )
  return (
    <div className="flex h-full w-full items-center overflow-hidden p-1" onDoubleClick={onEdit}>
      <div style={style} className="max-h-full w-full whitespace-pre-wrap break-words">{content}</div>
    </div>
  )
}
