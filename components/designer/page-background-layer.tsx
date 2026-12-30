import { useEditorArtwork } from "@/components/designer/artwork-display"
import type { RectPx } from "@/components/designer/mail-spec"
import type { PageBackground } from "@/types/designer"

// The board starts at trim. Fit artwork in the same larger bleed box
// used by the PDF renderer, keeping coordinates relative to trim.
export function PageBackgroundLayer({ background, bleed }: { background?: PageBackground; bleed?: RectPx }) {
  const { resolve, original, failed, waiting } = useEditorArtwork()
  if (!background || (!background.color && !background.image)) return null
  const image = background.image
  const src = resolve(image)
  const frame = bleed ? { left: bleed.x, top: bleed.y, width: bleed.w, height: bleed.h } : undefined
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" style={frame} aria-hidden="true">
      {background.color ? (
        <div className="absolute inset-0" style={{ backgroundColor: background.color }} />
      ) : null}
      {image && src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          draggable={false}
          onError={original(image) ? failed : undefined}
          alt=""
          className={`absolute inset-0 h-full w-full ${
            image.fit === "contain" ? "object-contain" : "object-cover"
          }`}
          style={{ opacity: image.opacity ?? 1 }}
        />
      ) : image ? (
        <span className="absolute bottom-2 left-2 rounded bg-card px-2 py-1 text-sm text-destructive">
          {waiting?.(image) ?? "Background image unavailable"}
        </span>
      ) : null}
    </div>
  )
}
