"use client"

import { PaintBucket } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useEditorArtwork } from "@/components/designer/artwork-display"
import { AssetPicker } from "@/components/designer/asset-picker"
import { ColorField } from "@/components/designer/inspector/fields/color-field"
import { ToggleGroupField } from "@/components/designer/inspector/fields/toggle-group-field"
import { SliderField } from "@/components/designer/inspector/fields/slider-field"
import { InspectorSection } from "@/components/designer/inspector/inspector-section"
import type { DesignerImageAsset, DesignerPage, PageBackground } from "@/types/designer"

export function BackgroundPanel({
  page,
  background,
  savedImages,
  imageLibraryError,
  isLoadingImages,
  isUploadingImage,
  onUploadImage,
  onPickImage,
  onChange,
}: {
  page: DesignerPage
  background?: PageBackground
  savedImages: DesignerImageAsset[]
  imageLibraryError: string | null
  isLoadingImages: boolean
  isUploadingImage: boolean
  onPickImage: (asset: DesignerImageAsset) => void
  onUploadImage: (file: File, name: string) => Promise<boolean>
  onChange: (next: PageBackground | undefined) => void
}) {
  const commit = (next: PageBackground) => {
    onChange(!next.color && !next.image ? undefined : next)
  }
  const image = background?.image
  const { resolve, waiting } = useEditorArtwork()

  return (
    <div className="space-y-4 bg-card p-4 text-foreground">
      <div className="rounded-lg border border-border bg-card p-3">
        <h2 className="text-lg font-semibold text-foreground">Background</h2>
        <p className="mt-1 text-xs capitalize text-muted-foreground">Applies to the {page} of your mail piece.</p>
      </div>

      <InspectorSection title="Color" icon={PaintBucket}>
        <ColorField
          label="Background color"
          value={background?.color}
          allowClear
          onChange={(color) => commit({ ...background, color })}
        />
      </InspectorSection>

      <InspectorSection title="Full-bleed image" icon={PaintBucket}>
        {image ? (
          <div className="space-y-3">
            {!resolve(image) ? (
              <p role="alert" className="text-sm text-destructive">
                {waiting?.(image) ?? "This background image is unavailable. Remove or replace it before viewing the proof."}
              </p>
            ) : (
              <>
                <ToggleGroupField
                  label="Fit"
                  value={image.fit}
                  options={[
                    { value: "cover", label: "Cover" },
                    { value: "contain", label: "Contain" },
                  ]}
                  onChange={(v) =>
                    commit({ ...background, image: { ...image, fit: v as "cover" | "contain" } })
                  }
                />
                <SliderField
                  label="Opacity"
                  value={image.opacity ?? 1}
                  min={0.05}
                  max={1}
                  step={0.05}
                  format={(v) => `${Math.round(v * 100)}%`}
                  onChange={(opacity) => commit({ ...background, image: { ...image, opacity } })}
                />
              </>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full bg-transparent text-red-300"
              onClick={() => commit({ ...background, image: undefined })}
            >
              Remove background image
            </Button>
          </div>
        ) : (
          <p className="mb-2 text-xs leading-5 text-muted-foreground">
            Full-bleed images extend into the print bleed and may be trimmed at the edges.
          </p>
        )}
        <AssetPicker
          mode="background"
          savedImages={savedImages}
          imageLibraryError={imageLibraryError}
          isLoadingImages={isLoadingImages}
          isUploadingImage={isUploadingImage}
          onUploadImage={onUploadImage}
          onPick={onPickImage}
        />
      </InspectorSection>
    </div>
  )
}
