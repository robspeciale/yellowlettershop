"use client"

import { ImageIcon, Replace } from "lucide-react"
import { Button } from "@/components/ui/button"
import { InspectorSection } from "@/components/designer/inspector/inspector-section"
import { ToggleGroupField } from "@/components/designer/inspector/fields/toggle-group-field"
import { ImageCropDialog } from "@/components/designer/inspector/panels/image-crop-dialog"
import { checkedImage } from "@/components/designer/checked-image"
import { useEditorArtwork } from "@/components/designer/artwork-display"
import type { ImageDesignElement } from "@/types/designer"

export function ImageInspector({
  element,
  onUpdate,
  onReplace,
}: {
  element: ImageDesignElement
  onUpdate: (updates: Partial<ImageDesignElement>) => void
  onReplace: () => void
}) {
  const src = checkedImage(element)
  const { original, waiting } = useEditorArtwork()
  return (
    <InspectorSection title="Image" icon={ImageIcon}>
      <ToggleGroupField
        label="Fit"
        value={element.fit ?? "contain"}
        options={[
          { value: "cover", label: "Cover" },
          { value: "contain", label: "Contain" },
        ]}
        onChange={(v) => onUpdate({ fit: v as "cover" | "contain" })}
      />
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="w-full bg-transparent"
        onClick={onReplace}
      >
        <Replace className="mr-2 h-4 w-4" />
        Replace image
      </Button>
      {original(element) ? (
        <p role="status" className="text-sm text-muted-foreground">
          You can change the fit. Cropping a private image is paused to protect the original.
        </p>
      ) : src ? (
        <ImageCropDialog key={src} src={src} onCropped={(dataUrl) =>
          onUpdate({ src: dataUrl, sourceUrl: undefined, assetId: undefined })} />
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          {waiting?.(element) ?? "Image unavailable. Replace it or remove it before viewing the proof."}
        </p>
      )}
    </InspectorSection>
  )
}
