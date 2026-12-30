import { Encodings, Font, FontNames } from '@pdf-lib/standard-fonts'
import type { TextDesignElement } from '@/types/designer'
import { extractTokens, resolveFieldKey, TOKEN_RE } from './tokens/token-engine'
import type { TokenContext } from './tokens/recipient-map'
import { TextReview } from './text-review'
import { glyphBounds } from './text-bounds'

const maxLength = 100_000

// Draft substitutions may omit unknown tokens. In a proof, each referenced
// value must have an identified source, even if the rest of the line fits.
export function checkProofFields(source: string) {
  if (typeof source !== 'string' || source.length > maxLength ||
      /[{}]/.test(source.replace(TOKEN_RE, ''))) throw new TextReview('field')
  const fields = extractTokens(source)
  if (fields.includes('property_address')) throw new TextReview('property')
  return fields
}

export function mergeProofText(source: string, ctx: TokenContext) {
  const fields = checkProofFields(source)
  if (!fields.length) return source
  let length = source.length
  return source.replace(TOKEN_RE, (token, name: string) => {
    const key = resolveFieldKey(name)
    if (typeof key !== 'string') throw new TextReview('field')
    const field = Object.hasOwn(ctx.values, key) ? key : name
    const value = Object.hasOwn(ctx.values, field) && ctx.values[field]
    if (typeof value !== 'string' || !value.trim() || /[{}\r\n]/.test(value)) throw new TextReview('field')
    length += value.length - token.length
    if (length > maxLength) throw new TextReview('fit')
    return value
  })
}

// Explicit mappings for the designer's original standard-font choices.
// Never turn an unknown uploaded face or handwriting into a stock font.
export function proofFace(item: TextDesignElement): FontNames {
  const italic = item.fontStyle === 'italic'
  const heavy = item.fontWeight === 'bold' || item.fontWeight === 700
  if ((item.fontStyle !== undefined && item.fontStyle !== 'normal' && !italic) ||
      (item.fontWeight !== undefined && item.fontWeight !== 400 && item.fontWeight !== 'normal' && !heavy) ||
      (item.textDecoration ?? 'none') !== 'none' || (item.letterSpacing ?? 0) !== 0) throw new TextReview('font')
  switch (item.fontFamily ?? 'arial') {
    case 'arial': case 'Arial': case 'Helvetica':
      if (italic) return heavy ? FontNames.HelveticaBoldOblique : FontNames.HelveticaOblique
      return heavy ? FontNames.HelveticaBold : FontNames.Helvetica
    case 'times': case 'Times': case 'Times New Roman': case 'Times-Roman':
      if (italic) return heavy ? FontNames.TimesRomanBoldItalic : FontNames.TimesRomanItalic
      return heavy ? FontNames.TimesRomanBold : FontNames.TimesRoman
    case 'courier': case 'Courier': case 'Courier New':
      if (italic) return heavy ? FontNames.CourierBoldOblique : FontNames.CourierOblique
      return heavy ? FontNames.CourierBold : FontNames.Courier
    default: throw new TextReview('font')
  }
}

type Box = { x: number; y: number; width: number; height: number }
export type ProofLine = { copy: string; x: number; baseline: number; width: number; ink?: Box }

// Frame clearance uses all four corners. For trim, check the actual line
// bounds so empty corners of a rotated frame do not invalidate a proof.
export function textFootprint(item: Box & { rotation?: number }, area?: Box): Box {
  const angle = ((item.rotation ?? 0) % 360) * Math.PI / 180
  const cos = Math.cos(angle), sin = Math.sin(angle)
  const { width, height } = area ?? item
  const dx = (width * Math.abs(cos) + height * Math.abs(sin)) / 2
  const dy = (height * Math.abs(cos) + width * Math.abs(sin)) / 2
  const u = area ? area.x + width / 2 - item.width / 2 : 0
  const v = area ? area.y + height / 2 - item.height / 2 : 0
  return {
    x: item.x + item.width / 2 + u * cos - v * sin - dx,
    y: item.y + item.height / 2 + u * sin + v * cos - dy,
    width: 2 * dx, height: 2 * dy,
  }
}

export function checkTextFrame(item: TextDesignElement, lines: ProofLine[], w: number, h: number) {
  for (const line of lines) {
    if (!line.ink) continue
    const { x, y, width, height } = textFootprint(item, line.ink)
    if (!(x >= -1e-7 && x + width <= w + 1e-7 && y >= -1e-7 && y + height <= h + 1e-7)) {
      throw new TextReview('visibility')
    }
  }
}

export function checkTextStyle(item: TextDesignElement) {
  const face = proofFace(item)
  const alpha = item.opacity ?? 1
  const color = item.color ?? '#111827'
  if (typeof color !== 'string' || !/^#(?:[a-f0-9]{3}|[a-f0-9]{6})$/i.test(color) ||
      !Number.isFinite(alpha) || alpha <= 0 || alpha > 1) throw new TextReview('visibility')
  const { width, height, fontSize, textAlign = 'left', lineHeight = 1.2 } = item
  if (![width, height, fontSize, lineHeight, item.x, item.y, item.rotation ?? 0].every(Number.isFinite) ||
      width <= 8 || height <= 8 || fontSize < 6 || lineHeight < 1 ||
      !['left', 'right', 'center'].includes(textAlign)) throw new TextReview('fit')
  return face
}

// Match pdf-lib's unkerned standard-font output. Measure glyphs once.
// All positions use the editor's 100 units per inch, from the frame top.
export function layoutText(item: TextDesignElement, text: string) {
  const face = checkTextStyle(item)
  const font = Font.load(face)
  const { width, height, fontSize: size, textAlign = 'left', lineHeight = 1.2 } = item
  const padding = 4
  const available = width - 2 * padding
  const advance = size * lineHeight
  if (!Number.isFinite(advance) || typeof text !== 'string' || text.length > maxLength) throw new TextReview('fit')
  const ascent = size * (font.Ascender || font.FontBBox[3]) / 1000
  const descent = -size * (font.Descender || font.FontBBox[1]) / 1000
  const lines: ProofLine[] = []
  function add(copy: string, printed: number) {
    if (printed > available + 1e-7 || ascent + descent + advance * lines.length > height - 2 * padding + 1e-7) {
      throw new TextReview('fit')
    }
    const x = textAlign === 'center' ? (width - printed) / 2 : textAlign === 'right' ? width - padding - printed : padding
    lines.push({ copy, width: printed, x, baseline: 0 })
  }
  // Preserve paragraph boundaries, including blank lines. A soft break
  // consumes one separating space. An indivisible word must fit intact.
  for (const paragraph of text.replace(/\r\n?/g, '\n').split('\n')) {
    let line = '', used = 0
    const gap = font.getWidthOfGlyph('space')
    if (!gap) throw new TextReview('glyph')
    const space = gap * size / 1000
    for (const [index, word] of paragraph.split(' ').entries()) {
      let units = 0
      for (const ch of word) {
        const point = ch.codePointAt(0)!
        if (!Encodings.WinAnsi.canEncodeUnicodeCodePoint(point)) throw new TextReview('glyph')
        const code = Encodings.WinAnsi.encodeUnicodeCodePoint(point)
        const amount = font.getWidthOfGlyph(code.name)
        if (!amount) throw new TextReview('glyph')
        units += amount
      }
      const measured = units * size / 1000
      if (measured > available + 1e-7) throw new TextReview('fit')
      if (index && used + space + measured > available + 1e-7) {
        add(line, used)
        line = word
        used = measured
      } else {
        line += (index ? ' ' : '') + word
        used += (index ? space : 0) + measured
      }
    }
    add(line, used)
  }
  const start = (height + ascent - descent - (lines.length - 1) * advance) / 2
  let previousBottom = 0
  for (const [i, line] of lines.entries()) {
    line.baseline = start + i * advance
    if (!line.copy.trim()) continue
    let left = width, right = 0, top = height, bottom = 0
    let cursor = line.x
    for (const ch of line.copy) {
      const glyph = Encodings.WinAnsi.encodeUnicodeCodePoint(ch.codePointAt(0)!)
      const next = cursor + font.getWidthOfGlyph(glyph.name)! * size / 1000
      if (ch.trim()) {
        const bounds = glyphBounds(face, ch)
        left = Math.min(left, cursor - bounds.left * size / 1000)
        right = Math.max(right, next + bounds.right * size / 1000)
        top = Math.min(top, line.baseline - bounds.top * size / 1000)
        bottom = Math.max(bottom, line.baseline + bounds.bottom * size / 1000)
      }
      cursor = next
    }
    if (left < -1e-7 || right > width + 1e-7 || top < previousBottom - 1e-7 || bottom > height + 1e-7) {
      throw new TextReview('fit')
    }
    line.ink = { x: left, y: top, width: right - left, height: bottom - top }
    previousBottom = bottom
  }
  return { face, lines }
}
