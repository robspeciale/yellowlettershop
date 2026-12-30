"use client"

import { useMemo } from "react"
import type { QrDesignElement } from "@/types/designer"
import { qrMargin, qrPath, qrPreview } from "./qr-layout"

export function QrRenderer({ item }: { item: QrDesignElement }) {
  // A new value replaces the old symbol in the same render. There is no
  // previous image or delayed encoder response to recover on failure.
  const preview = useMemo(() => qrPreview(item), [item])
  if (item.hidden) return null
  if (preview.pending) {
    return (
      <span role="img" aria-label={preview.message} title={preview.message}
        className="flex h-full w-full items-center justify-center overflow-hidden bg-white text-xs text-slate-700">
        QR
      </span>
    )
  }
  const matrix = preview.encoded.modules
  const size = matrix.size + 2 * qrMargin
  return (
    <svg role="img" aria-label={item.name || "QR code"} width="100%" height="100%"
      viewBox={`0 0 ${size} ${size}`} preserveAspectRatio="xMidYMid meet">
      <rect width={size} height={size} fill={preview.light} />
      <path d={qrPath(matrix)} fill={preview.dark} />
    </svg>
  )
}
