import { DESIGNER_MODULES } from "./module-definitions"
import type { DesignerImageAsset } from "@/types/designer"

// One drag protocol for every module card AND every saved-image thumbnail.
export const DND_MIME = "application/x-yls-designer"
const LEGACY_MODULE_MIME = "application/x-yls-module"

export type DesignerDragPayload =
  | { kind: "module"; moduleId: string }
  | { kind: "asset"; asset: DesignerImageAsset }

// Drag data can leave this tab. Only a short-lived handle travels with it.
// The picker checks that the object is still in the current view on drop.
let drag: { key: string; asset: DesignerImageAsset; started: number } | undefined
export function releaseDrag() { drag = undefined }

export function setDragPayload(dt: DataTransfer, payload: DesignerDragPayload): void {
  releaseDrag()
  if (payload.kind === "asset") {
    const key = crypto.randomUUID()
    dt.setData(DND_MIME, JSON.stringify({ kind: "asset", key }))
    drag = { key, asset: payload.asset, started: performance.now() }
  } else {
    dt.setData(DND_MIME, JSON.stringify({ kind: "module", moduleId: payload.moduleId }))
  }
  dt.effectAllowed = "copy"
}

function modulePayload(id: unknown): DesignerDragPayload | null {
  return typeof id === "string" && DESIGNER_MODULES.some(item => item.id === id)
    ? { kind: "module", moduleId: id } : null
}

export function readDragPayload(dt: DataTransfer): DesignerDragPayload | null {
  const current = drag
  releaseDrag()
  const raw = dt.getData(DND_MIME)
  if (!raw) return modulePayload(dt.getData(LEGACY_MODULE_MIME))
  if (raw.length > 160) return null
  try {
    const parsed = JSON.parse(raw)
    if (parsed?.kind === "module") return modulePayload(parsed.moduleId)
    if (current && parsed?.kind === "asset" && parsed.key === current.key && Object.keys(parsed).length === 2) {
      const age = performance.now() - current.started
      if (age >= 0 && age < 60_000) return { kind: "asset", asset: current.asset }
    }
  } catch {
    return null
  }
  return null
}

/** Zoom/pan-correct cursor → canvas-space mapping (extracted verbatim). */
export function dropPointToCanvas(
  event: { clientX: number; clientY: number },
  rect: { left: number; top: number },
  pan: { x: number; y: number },
  canvasScale: number,
): { x: number; y: number } {
  return {
    x: (event.clientX - rect.left - pan.x) / canvasScale,
    y: (event.clientY - rect.top - pan.y) / canvasScale,
  }
}
