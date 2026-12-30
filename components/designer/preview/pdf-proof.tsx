"use client"

import { useEffect, useRef, useState } from "react"
import { Loader2, ZoomIn, ZoomOut } from "lucide-react"
import { Button } from "@/components/ui/button"
import { renderProof } from "./pdf-render"

type Side = "Front" | "Back"

// Phones show about two and a half screens of width, so printed text is readable
// with little panning. Larger screens use every rendered pixel.
export const zoomedPage = "h-auto w-[240vw] max-w-none sm:w-auto"

export function PdfProof({ pdf, retry, onDisplay }: {
  pdf: Blob
  retry: () => void
  onDisplay?: (pdf: Blob, side: Side) => void
}) {
  const front = useRef<HTMLCanvasElement>(null)
  const back = useRef<HTMLCanvasElement>(null)
  const [side, setSide] = useState<Side>("Front")
  const [zoomed, setZoomed] = useState(false)
  const [rendered, setRendered] = useState<{ pdf: Blob; status: "ready" | "error" }>()
  const status = rendered?.pdf === pdf ? rendered.status : "loading"

  useEffect(() => {
    if (!front.current || !back.current) return
    setRendered(undefined)
    setSide("Front")
    setZoomed(false)
    const controller = new AbortController()
    const { signal } = controller
    renderProof(pdf, [front.current, back.current], signal).then(
      () => { if (!signal.aborted) setRendered({ pdf, status: "ready" }) },
      () => { if (!signal.aborted) setRendered({ pdf, status: "error" }) },
    )
    return () => controller.abort()
  }, [pdf])

  const ready = status === "ready"
  // Both pages have rendered, but only the selected side is visible.
  useEffect(() => {
    if (ready && !document.hidden) onDisplay?.(pdf, side)
  }, [ready, pdf, side, onDisplay])

  return (
    <div className="flex h-full w-full min-w-0 flex-col">
      <div className="flex flex-wrap items-center gap-1 border-b bg-background p-2">
        {(["Front", "Back"] as const).map((label) => (
          <Button
            key={label}
            type="button"
            size="sm"
            variant={side === label ? "brand" : "ghost"}
            aria-pressed={side === label}
            disabled={!ready}
            onClick={() => setSide(label)}
          >
            {label}
          </Button>
        ))}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="ml-auto"
          disabled={!ready}
          onClick={() => setZoomed(!zoomed)}
        >
          {zoomed ? <><ZoomOut /> Fit</> : <><ZoomIn /> Zoom</>}
        </Button>
      </div>
      <div
        role="region"
        aria-label="Proof page"
        tabIndex={zoomed ? 0 : undefined}
        className="flex min-h-0 flex-1 overflow-auto p-1 sm:p-3"
      >
        {status === "loading" && (
          <div role="status" className="m-auto flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading both sides…
          </div>
        )}
        {status === "error" && (
          <div role="alert" className="m-auto space-y-3 text-center text-sm">
            <p>We could not display the proof. Try again or download the PDF.</p>
            <Button type="button" variant="outline" size="sm" onClick={retry}>Retry</Button>
          </div>
        )}
        {(["Front", "Back"] as const).map((label) => (
          <canvas
            key={label}
            ref={label === "Front" ? front : back}
            hidden={!ready || label !== side}
            role="img"
            aria-label={`${label} of design proof`}
            className={`m-auto shrink-0 bg-white shadow-sm ${zoomed ? zoomedPage : "max-h-full max-w-full object-contain"}`}
          />
        ))}
      </div>
    </div>
  )
}
