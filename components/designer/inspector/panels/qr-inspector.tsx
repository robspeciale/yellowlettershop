"use client"

import { useId, useMemo } from "react"
import { qrPreview } from "@/components/designer/qr-layout"
import { QrCode } from "lucide-react"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { InspectorSection } from "@/components/designer/inspector/inspector-section"
import { ColorField } from "@/components/designer/inspector/fields/color-field"
import { labelClass } from "@/components/designer/inspector/inspector-styles"
import type { QrDesignElement } from "@/types/designer"

// A textarea exposes LF for all line endings. Keep existing CRLF or CR
// separators in stored QR text when editing the rest of the payload.
function editValue(previous: string, value: string) {
  if (typeof previous !== "string") return value
  const separators = previous.match(/\r\n?|\n/g)
  if (!separators) return value
  let index = 0
  return value.replace(/\n/g, () => separators[index++] ?? separators[0])
}

export function QrInspector({
  element,
  onUpdate,
}: {
  element: QrDesignElement
  onUpdate: (updates: Partial<QrDesignElement>) => void
}) {
  const id = useId()
  const preview = useMemo(() => qrPreview(element), [element])
  const update = (patch: Partial<QrDesignElement>) => { if (!element.locked) onUpdate(patch) }
  return (
    <InspectorSection title="QR Code" icon={QrCode}>
      <fieldset className="space-y-3" disabled={element.locked}>
        <div className="space-y-1">
          <Label htmlFor={id} className={labelClass}>QR value</Label>
          <Textarea id={id} aria-describedby={id + "-help"} rows={3}
            value={element.value ?? ""} onChange={(event) => update({
              value: editValue(element.value ?? "", event.target.value),
            })} />
          <p id={id + "-help"} role="status" className="text-xs text-muted-foreground">
            {preview.pending ? preview.message : "The code stays square and centered. Keep its blank border clear."}
          </p>
        </div>
        <ColorField label="Foreground" value={element.foreground}
          onChange={(foreground) => update({ foreground: foreground ?? "#111827" })} />
        <ColorField label="Background" value={element.background}
          onChange={(background) => update({ background: background ?? "#ffffff" })} />
      </fieldset>
    </InspectorSection>
  )
}
