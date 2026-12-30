import type { DesignElement } from '@/types/designer'
import { textFootprint } from './text-layout'
import { rectsOverlap } from './postage'
import { qrBounds } from './qr-layout'

// The legacy static postcard renderer can wrap beyond the original text
// frame. Use measured copy when a lower layer must remain legible.
export function needsMeasuredCopy(item: DesignElement, layers: DesignElement[]) {
  const order = layers.indexOf(item)
  return layers.some((other, i) => !other.hidden && (other.type === 'qr' || other.type === 'table') &&
    (other.zIndex < item.zIndex || (other.zIndex === item.zIndex && i < order)))
}

// PDF operators survive a later layer covering them. Inspect layers on one
// side in paint order, including equal z-index ties and graphic strokes.
export function layerCovers(item: DesignElement, layers: DesignElement[], frame = textFootprint(item)) {
  const order = layers.indexOf(item)
  return layers.some((other, i) => {
    if (!other || i === order || other.hidden || other.type === 'postage' ||
        other.zIndex < item.zIndex || (other.zIndex === item.zIndex && i < order)) return false
    if (other.type === 'text' && typeof other.content === 'string' && !other.content.trim()) return false
    if (![other.x, other.y, other.width, other.height, other.rotation ?? 0, other.zIndex].every(Number.isFinite) ||
        other.width <= 0 || other.height <= 0) return true
    if (other.type === 'qr') return rectsOverlap(frame, qrBounds(other))
    if (other.type !== 'graphic') return rectsOverlap(frame, textFootprint(other))
    // Rotate the stroke with its rectangle so the outer corners are included.
    const stroke = other.shape === 'line' ? Math.max(2, other.strokeWidth ?? 4) : other.strokeWidth ?? 0
    if (!Number.isFinite(stroke) || stroke < 0) return true
    return rectsOverlap(frame, textFootprint(other, {
      x: -stroke / 2, y: -stroke / 2, width: other.width + stroke, height: other.height + stroke,
    }))
  })
}
