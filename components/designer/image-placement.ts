import { privateSource } from '@/lib/assets/design-source'
import type { ArtworkReference } from '@/lib/assets/artwork-reference'
import type { DesignElement, DesignerDocument, DesignerPage, ImageDesignElement } from '@/types/designer'
import { LEGACY_FALLBACK_FORMAT, specRectsPx } from './mail-spec'
import { createModuleElement } from './module-definitions'
import { rectsOverlap } from './postage'

export type Point = { x: number; y: number }
export type ImageDestination =
  | { kind: 'insert'; center?: Point }
  | { kind: 'replace'; target: string }
  | { kind: 'background' }

export class PlacementHold extends Error {
  constructor(readonly issue: 'target' | 'area' | 'background') {
    super('Check the image placement.')
  }
}

// Check the largest footprint after rotation about the frame center.
// Conservative clearance is deliberate around supplier mailing marks.
function bounds({ x, y, width, height, rotation = 0 }: DesignElement) {
  if (![x, y, width, height, rotation].every(Number.isFinite) || width <= 0 || height <= 0) {
    throw new PlacementHold('area')
  }
  if (rotation % 180 === 0) return { x, y, width, height }
  const radians = (rotation % 360) * Math.PI / 180
  const cos = Math.abs(Math.cos(radians)), sin = Math.abs(Math.sin(radians))
  const w = width * cos + height * sin, h = width * sin + height * cos
  return { x: x + (width - w) / 2, y: y + (height - h) / 2, width: w, height: h }
}

// Check the target before saving a new file and again on final placement.
export function frameForOriginal(doc: DesignerDocument, page: DesignerPage, where: ImageDestination) {
  const elements = doc.pages[page]
  const spec = specRectsPx(doc.formatId ?? LEGACY_FALLBACK_FORMAT, doc.orientation)
  const mailing = page === 'back' ? spec.reservedBack : undefined
  if (where.kind === 'background') {
    if (mailing?.length || elements.some(el => el.type === 'postage')) throw new PlacementHold('background')
    return null
  }

  let layer: ImageDesignElement
  if (where.kind === 'replace') {
    const matches = elements.filter(item => item.id === where.target)
    const selected = matches[0]
    if (matches.length !== 1 || selected.type !== 'image' || selected.hidden || selected.locked) {
      throw new PlacementHold('target')
    }
    layer = { ...selected }
    delete layer.sourceUrl
    delete layer.content
  } else if (where.kind === 'insert') {
    const top = elements.reduce((value, el) => Math.max(value, el.zIndex), 0)
    const item = createModuleElement('image', { x: 0, y: 0 }, top + 1)
    if (item.type !== 'image') throw new PlacementHold('target')
    const center = where.center ?? { x: spec.trim.w / 2, y: spec.trim.h / 2 }
    if (![center.x, center.y].every(Number.isFinite) || center.x < 0 || center.y < 0 ||
        center.x >= spec.trim.w || center.y >= spec.trim.h) throw new PlacementHold('area')
    layer = { ...item, x: center.x - item.width / 2, y: center.y - item.height / 2 }
  } else {
    throw new PlacementHold('target')
  }
  const frame = bounds(layer)
  if (elements.some(el => el.type === 'postage' && rectsOverlap(frame, bounds(el))) ||
      mailing?.some(box => rectsOverlap(frame, box))) {
    throw new PlacementHold('area')
  }
  return layer
}

// The library and browser keep their own transient information. A design
// retains only an opaque reference and the user's layer properties.
export function placeOriginal(
  doc: DesignerDocument, page: DesignerPage, ref: ArtworkReference, where: ImageDestination,
): { next: DesignerDocument; selected?: string } {
  const source = privateSource(ref)
  const elements = doc.pages[page]
  const frame = frameForOriginal(doc, page, where)
  if (!frame) {
    const background = doc.backgrounds?.[page]
    const image = { ...source, fit: background?.image?.fit ?? 'cover', opacity: background?.image?.opacity ?? 1 }
    return { next: { ...doc, backgrounds: { ...doc.backgrounds, [page]: { ...background, image } } } }
  }
  const layer = { ...frame, ...source }
  const updated = where.kind === 'insert' ? [...elements, layer]
    : elements.map(el => el.id === layer.id ? layer : el)
  return { next: { ...doc, pages: { ...doc.pages, [page]: updated } }, selected: layer.id }
}
