// Single source of truth for designer print geometry.
//
// Pure & self-contained (no imports) so it is identical for the canvas,
// preflight, and the server PDF renderer, and trivially unit-testable.
//
// Coordinate model: ONE design space = inches x DESIGN_PPI (100).
//   - on-screen scaling is the existing `zoom` (no separate display DPI)
//   - print = a pure x PRINT_SCALE (3) multiply -> 300 DPI
// The 4 x 6 back uses the supplier template and earlier proof measurements.
// Confirm the final merged address and barcode with the printer before release.

export type MailFormatId =
  | 'postcard_4x6'
  | 'postcard_6x9'
  | 'postcard_6x11'
  | 'letter_8_5x11'

export type MailOrientation = 'portrait' | 'landscape'

export interface CanvasSizePx {
  width: number
  height: number
}

export interface RectPx {
  x: number
  y: number
  w: number
  h: number
}

export interface SpecRects {
  trim: RectPx
  bleed: RectPx
  safe: RectPx
  textMetrics?: 'postcard_4x6'
  reservedBack?: ReadonlyArray<{
    area: 'return address' | 'postage' | 'delivery address'
    x: number; y: number; width: number; height: number
  }>
}

export interface MailFormat {
  id: MailFormatId
  label: string
  /** Portrait-natural physical size in inches (width <= height). */
  widthIn: number
  heightIn: number
  bleedIn: number
  safeIn: number
  isLetter: boolean
}

export const DESIGN_PPI = 100
export const PRINT_DPI = 300
export const PRINT_SCALE = PRINT_DPI / DESIGN_PPI // 3
/** The legacy fixed portrait artboard, used to remap built-in templates. */
export const LEGACY_CANVAS: CanvasSizePx = { width: 862, height: 1112 }

export const MAIL_FORMATS: Record<MailFormatId, MailFormat> = {
  postcard_4x6: {
    id: 'postcard_4x6',
    label: 'Postcard 4×6',
    widthIn: 4,
    heightIn: 6,
    bleedIn: 0.125,
    safeIn: 0.25,
    isLetter: false,
  },
  postcard_6x9: {
    id: 'postcard_6x9',
    label: 'Postcard 6×9',
    widthIn: 6,
    heightIn: 9,
    bleedIn: 0.125,
    safeIn: 0.25,
    isLetter: false,
  },
  postcard_6x11: {
    id: 'postcard_6x11',
    label: 'Postcard 6×11',
    widthIn: 6,
    heightIn: 11,
    bleedIn: 0.125,
    safeIn: 0.25,
    isLetter: false,
  },
  letter_8_5x11: {
    id: 'letter_8_5x11',
    label: 'Letter 8.5×11',
    widthIn: 8.5,
    heightIn: 11,
    bleedIn: 0.125,
    safeIn: 0.1875,
    isLetter: true,
  },
}

export const DEFAULT_MAIL_FORMAT: MailFormatId = 'postcard_6x9'
const senderInset = MAIL_FORMATS.postcard_4x6.safeIn * DESIGN_PPI
export const POSTCARD_4X6_SENDER = {
  area: 'return address', x: senderInset, y: senderInset, width: 262, height: 95,
} as const

// Coordinates start at the upper-left trim corner. Redstone labels the 1.97 inch shading as 2 inches.
export const POSTCARD_4X6_BACK = [
  POSTCARD_4X6_SENDER,
  { area: 'postage', x: 495, y: 25, width: 80, height: 84 },
  { area: 'delivery address', x: 200, y: 200, width: 400, height: 200 },
  // Earlier proofs centered long addresses beyond the shaded area.
  { area: 'delivery address', x: 85, y: 183, width: 432, height: 113 },
] as const

// The PDF centers the Helvetica ascender (718 units), leaving descenders below it.
// Allow for the full font bounds on both sides of that center, in 1,000 units per em.
export function postcardTextHeight(text: { fontSize: number; fontWeight?: string | number; lineHeight?: number }) {
  const bold = text.fontWeight === 'bold' || (typeof text.fontWeight === 'number' && text.fontWeight >= 600)
  const bottom = bold ? -228 : -225
  const top = bold ? 962 : 931
  const ink = text.fontSize * Math.max(718 - 2 * bottom, 2 * top - 718) / 1000
  return Math.max(ink, text.fontSize * (text.lineHeight ?? 1.2) + 8)
}

/** Docs saved before formats existed are letter-sized at the legacy scale. */
export const LEGACY_FALLBACK_FORMAT: MailFormatId = 'letter_8_5x11'

export function isMailFormatId(value: unknown): value is MailFormatId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(MAIL_FORMATS, value)
}

export function isMailOrientation(value: unknown): value is MailOrientation {
  return value === 'portrait' || value === 'landscape'
}

export class InvalidArtwork extends Error {}

function field<T>(
  document: object, key: 'formatId' | 'orientation',
  check: (value: unknown) => value is T,
): T | undefined {
  if (!(key in document)) return
  const value = (document as Record<string, unknown>)[key]
  if (!Object.prototype.hasOwnProperty.call(document, key) || !check(value)) {
    throw new InvalidArtwork('Review the saved design size and orientation.')
  }
  return value
}

// A preview request may supply missing dimensions for a legacy document.
// An explicit value in the artwork cannot be silently overridden.
export function designGeometry(document: object, request: object = {}) {
  const storedSize = field(document, 'formatId', isMailFormatId)
  const requestedSize = field(request, 'formatId', isMailFormatId)
  const storedOrientation = field(document, 'orientation', isMailOrientation)
  const requestedOrientation = field(request, 'orientation', isMailOrientation)
  if ((storedSize && requestedSize && storedSize !== requestedSize) ||
      (storedOrientation && requestedOrientation && storedOrientation !== requestedOrientation)) {
    throw new InvalidArtwork('The requested size or orientation differs from the design.')
  }
  return {
    formatId: storedSize ?? requestedSize ?? LEGACY_FALLBACK_FORMAT,
    orientation: storedOrientation ?? requestedOrientation ?? 'portrait',
  } as const
}

function orientedInches(
  fmt: MailFormat,
  orientation: MailOrientation,
): { wIn: number; hIn: number } {
  return orientation === 'landscape'
    ? { wIn: fmt.heightIn, hIn: fmt.widthIn }
    : { wIn: fmt.widthIn, hIn: fmt.heightIn }
}

export function canvasSizePx(
  formatId: MailFormatId,
  orientation: MailOrientation,
): CanvasSizePx {
  const { wIn, hIn } = orientedInches(MAIL_FORMATS[formatId], orientation)
  return { width: wIn * DESIGN_PPI, height: hIn * DESIGN_PPI }
}

export function printSizePx(
  formatId: MailFormatId,
  orientation: MailOrientation,
): CanvasSizePx {
  const c = canvasSizePx(formatId, orientation)
  return { width: c.width * PRINT_SCALE, height: c.height * PRINT_SCALE }
}

export function specRectsPx(
  formatId: MailFormatId,
  orientation: MailOrientation,
): SpecRects {
  const fmt = MAIL_FORMATS[formatId]
  const { wIn, hIn } = orientedInches(fmt, orientation)
  const W = wIn * DESIGN_PPI
  const H = hIn * DESIGN_PPI
  const bleed = fmt.bleedIn * DESIGN_PPI
  const safe = fmt.safeIn * DESIGN_PPI

  return {
    trim: { x: 0, y: 0, w: W, h: H },
    bleed: { x: -bleed, y: -bleed, w: W + bleed * 2, h: H + bleed * 2 },
    safe: { x: safe, y: safe, w: W - safe * 2, h: H - safe * 2 },
    ...(formatId === 'postcard_4x6' && orientation === 'landscape' && { textMetrics: 'postcard_4x6' as const, reservedBack: POSTCARD_4X6_BACK }),
    // The two larger marked landscape guides label a 4 by 2 inch region.
    // Do not extrapolate 4 x 6 postage or return-address offsets.
    ...((formatId === 'postcard_6x9' || formatId === 'postcard_6x11') && orientation === 'landscape' && {
      reservedBack: [{ area: 'delivery address' as const, x: W - 4 * DESIGN_PPI, y: H - 2 * DESIGN_PPI,
        width: 4 * DESIGN_PPI, height: 2 * DESIGN_PPI }],
    }),
  }
}

export function canvasGuides(rects: SpecRects, page: 'front' | 'back'): SpecRects {
  return page === 'back' ? rects : { ...rects, reservedBack: undefined }
}

/**
 * Back-compat: ensure a document carries a valid `formatId`. Documents saved
 * before formats existed default to legacy letter — elements are NEVER
 * reflowed (no data loss); only the missing field is filled.
 */
export function withFormatId<T extends object>(
  doc: T,
): T & { formatId: MailFormatId } {
  return { ...doc, formatId: designGeometry(doc).formatId }
}

/**
 * Proportionally remap element geometry from one canvas space to another.
 * Used once to migrate the built-in templates into the inches×100 space.
 */
export function remapElements<
  T extends { x: number; y: number; width: number; height: number },
>(elements: T[], from: CanvasSizePx, to: CanvasSizePx): T[] {
  const sx = to.width / from.width
  const sy = to.height / from.height
  if (sx === 1 && sy === 1) return elements
  return elements.map((el) => ({
    ...el,
    x: el.x * sx,
    y: el.y * sy,
    width: el.width * sx,
    height: el.height * sy,
  }))
}
