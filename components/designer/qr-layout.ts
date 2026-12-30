import QRCode from 'qrcode'
import type { QrDesignElement } from '@/types/designer'
import type { TokenContext } from './tokens/recipient-map'
import { checkProofFields, mergeProofText, textFootprint } from './text-layout'
import { PRINT_SCALE } from './mail-spec'

export const qrMargin = 4
const maxLength = 4096
const reasons = {
  value: 'Enter text or a destination and check the personalization fields.',
  color: 'Use a dark code on a light background. Increase opacity for more contrast.',
  size: 'Enlarge the QR code or shorten its content so each square can print clearly.',
  frame: 'Move the whole QR code inside the finished page.',
  field: 'Check the QR code on each personalized proof before approving it.',
  covered: 'Move the QR code clear of other layers, including its blank border.',
  postage: 'Move the QR code clear of postage and mailing areas.',
} as const

export class QrReview extends Error {
  constructor(readonly issue: keyof typeof reasons) { super(reasons[issue]) }
}

function color(value: unknown) {
  if (typeof value !== 'string' || !/^#(?:[a-f0-9]{3}|[a-f0-9]{6})$/i.test(value)) throw new QrReview('color')
  return (value.length === 4 ? '#' + value.slice(1).replace(/./g, '$&$&') : value).toLowerCase()
}

function brightness(hex: string) {
  const n = parseInt(hex.slice(1), 16)
  return (n >> 16) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114
}

export function qrBounds(item: QrDesignElement) {
  const side = Math.min(item.width, item.height)
  // Never distort a square when the customer resizes just one axis.
  return textFootprint(item, {
    x: (item.width - side) / 2, y: (item.height - side) / 2, width: side, height: side,
  })
}

export function qrFrame(item: QrDesignElement, trim?: { w: number; h: number }) {
  if (![item.x, item.y, item.width, item.height, item.zIndex, item.rotation ?? 0].every(Number.isFinite) ||
      item.width <= 0 || item.height <= 0 || (item.hidden !== undefined && typeof item.hidden !== 'boolean')) {
    throw new QrReview('frame')
  }
  const area = qrBounds(item)
  if (trim && !(area.x >= -1e-7 && area.y >= -1e-7 && area.x + area.width <= trim.w + 1e-7 &&
      area.y + area.height <= trim.h + 1e-7)) throw new QrReview('frame')
  return area
}

export function qrSymbol(item: QrDesignElement, context?: TokenContext) {
  const dark = color(item.foreground ?? '#111827'), light = color(item.background ?? '#ffffff')
  const opacity = item.opacity ?? 1
  // Internal review thresholds only. Compare the darkest possible backing
  // under a light module with the lightest possible backing under a dark one.
  const high = brightness(light) * opacity, low = brightness(dark) * opacity + 255 * (1 - opacity)
  if (!Number.isFinite(opacity) || opacity <= 0 || opacity > 1 ||
      high < 155 || low > 100 || high - low < 100) throw new QrReview('color')
  const dimension = Math.min(item.width, item.height)
  const fits = (count: number) => dimension * PRINT_SCALE >= 3 * (count + 2 * qrMargin)
  if (!fits(21)) throw new QrReview('size')
  if (typeof item.value !== 'string' || item.value.length > maxLength) throw new QrReview('value')
  let fields: string[], content: string
  try {
    fields = checkProofFields(item.value)
    if (fields.length && !context) return { pending: true as const, fields, message: reasons.field }
    content = context ? mergeProofText(item.value, context) : item.value
  } catch {
    throw new QrReview('value')
  }
  if (!content.trim() || content.length > maxLength || /[\uD800-\uDFFF]/u.test(content)) throw new QrReview('value')
  let encoded: QRCode.QRCode
  try {
    encoded = QRCode.create(content, { errorCorrectionLevel: 'M' })
  } catch {
    throw new QrReview('size')
  }
  if (!fits(encoded.modules.size)) throw new QrReview('size')
  return { pending: false as const, content, dark, light, encoded }
}

export function qrPreview(item: QrDesignElement) {
  try {
    qrFrame(item)
    return qrSymbol(item)
  } catch (error) {
    if (!(error instanceof QrReview)) throw error
    return { pending: true as const, message: error.message }
  }
}

// One closed path per horizontal run. Avoid gaps between adjacent modules.
export function qrPath(matrix: QRCode.BitMatrix) {
  const runs: string[] = []
  for (let row = 0; row < matrix.size; row++) {
    for (let col = 0; col < matrix.size;) {
      if (!matrix.get(row, col)) { col++; continue }
      const start = col
      while (col < matrix.size && matrix.get(row, col)) col++
      runs.push('M' + (start + qrMargin) + ' ' + (row + qrMargin) + 'h' + (col - start) + 'v1H' + (start + qrMargin) + 'Z')
    }
  }
  return runs.join('')
}
