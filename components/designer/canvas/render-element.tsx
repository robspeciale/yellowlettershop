"use client"

import type { DesignerFont } from "@/components/designer/designer-fonts"
import { TextElement } from "./text-element"
import { TableElement } from "./table-element"
import { useEditorArtwork } from "@/components/designer/artwork-display"
import { isPlaceholder } from "@/components/designer/checked-image"
import { QrRenderer } from "@/components/designer/qr-renderer"
import { POSTAGE_DEFAULTS } from "@/components/designer/postage"
import type { DesignElement } from "@/types/designer"

// Moved verbatim from canvas-area (Phase 2 — behavior-preserving split).
// Render plumbing for new fields (fit/rotation/etc.) is added in Phase 3.
export function RenderElement({
  element,
  fonts,
  editing,
  pilot,
  onFinishEdit,
  onEdit,
  onUpdate,
}: {
  element: DesignElement
  fonts: DesignerFont[]
  editing: boolean
  pilot?: boolean
  onFinishEdit?: () => void
  onEdit: () => void
  onUpdate: (updates: Partial<DesignElement>) => void
}) {
  const { resolve, original, failed, waiting } = useEditorArtwork()
  if (element.type === "text") {
    return <TextElement item={element} fonts={fonts} pilot={pilot} editing={editing} onEdit={onEdit}
      onFinish={onFinishEdit} onChange={content => onUpdate({ content })} />
  }

  if (element.type === "image") {
    if (element.hidden) return null
    const src = resolve(element)
    if (!src) {
      return (
        <div className="flex h-full w-full items-center justify-center rounded border border-gray-300 bg-gray-100 px-3 text-center text-sm font-semibold uppercase tracking-wide text-gray-500">
          {isPlaceholder(element.src) ? element.src.slice(12) : waiting?.(element) ?? "Image unavailable"}
        </div>
      )
    }

    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        draggable={false}
        onError={original(element) ? failed : undefined}
        alt={element.name}
        className={`h-full w-full ${element.fit === "cover" ? "object-cover" : "object-contain"}`}
      />
    )
  }

  if (element.type === "graphic") {
    const radius =
      element.borderRadius != null
        ? `${element.borderRadius}px`
        : element.shape === "circle"
          ? "9999px"
          : element.shape === "badge"
            ? "12px"
            : "0"
    const height = element.shape === "line" ? Math.max(2, element.strokeWidth ?? 4) : "100%"
    return (
      <div
        className="h-full w-full"
        style={{
          background: element.shape === "line" ? element.stroke ?? element.fill : element.fill,
          border: element.strokeWidth ? `${element.strokeWidth}px solid ${element.stroke ?? element.fill}` : undefined,
          borderRadius: radius,
          height,
        }}
      />
    )
  }

  if (element.type === "qr") {
    return <QrRenderer item={element} />
  }

  if (element.type === "postage") {
    return (
      <div className="flex h-full w-full items-center justify-center rounded-sm border-2 border-dashed border-amber-500/70 bg-amber-500/10 text-center text-[10px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
        {POSTAGE_DEFAULTS[element.kind].label}
      </div>
    )
  }

  return <TableElement item={element} fonts={fonts} editing={editing} onEdit={onEdit}
    onFinish={onFinishEdit} onChange={cells => onUpdate({ cells })} />
}
