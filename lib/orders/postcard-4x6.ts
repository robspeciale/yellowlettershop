import { StandardFontEmbedder } from 'pdf-lib'
import { FontNames } from '@pdf-lib/standard-fonts'
import { z } from 'zod'
import type { TextDesignElement } from '@/types/designer'
import { rectsOverlap } from '@/components/designer/postage'
import { POSTCARD_4X6_BACK as reservedBack, POSTCARD_4X6_SENDER as sender, postcardTextHeight, specRectsPx } from '@/components/designer/mail-spec'
import { returnAddress } from './current-sender'
import { street } from './postal-key'

const { safe } = specRectsPx('postcard_4x6', 'landscape')
const regular = StandardFontEmbedder.for(FontNames.Helvetica)
const bold = StandardFontEmbedder.for(FontNames.HelveticaBold)
const color = z.string().regex(/^#[\da-f]{6}$/i)
const base = z.object({
  id: z.string().min(1), x: z.number().finite(), y: z.number().finite(),
  width: z.number().positive().finite(), height: z.number().positive().finite(),
  hidden: z.literal(false).optional(), opacity: z.literal(1).optional(), rotation: z.literal(0).optional(),
  zIndex: z.number().finite().optional(),
})
const text = base.extend({
  type: z.literal('text'), content: z.string().min(1).refine(s => s.trim() === s), color: color.optional(),
  fontSize: z.number().min(8).max(400), fontFamily: z.enum(['arial','Arial','Helvetica']).optional(),
  fontStyle: z.literal('normal').optional(), fontWeight: z.union([z.enum(['normal','bold']),z.literal(400),z.literal(700)]).optional(),
  lineHeight: z.number().min(1).max(2).optional(), letterSpacing: z.literal(0).optional(),
  textDecoration: z.literal('none').optional(), textAlign: z.enum(['left','center','right']).optional(),
})
const graphic = base.extend({
  type: z.literal('graphic'), shape: z.enum(['rectangle','circle']), fill: color,
  strokeWidth: z.literal(0).optional(), borderRadius: z.literal(0).optional(),
})
const element = z.discriminatedUnion('type', [text, graphic])
const background = z.object({ color: color.optional() }).strict()
const layout = z.object({
  orientation: z.literal('landscape'), formatId: z.literal('postcard_4x6'),
  pages: z.object({ front: z.array(z.unknown()), back: z.array(z.unknown()) }),
  backgrounds: z.object({ front: background.optional(), back: background.optional() }).optional(),
})

function fits(line: string, size: number, width: number, heavy = false, align = 'left') {
  if (!/^[ -~]+$/.test(line) || /[{}]/.test(line)) return false
  const font = heavy ? bold : regular
  // PDF drawText does not kern individual glyphs. Measure each glyph at the printed size.
  const advance = Array.from(line).reduce((sum, ch) => sum + font.widthOfTextAtSize(ch, size), 0)
  if (advance > width - 8) return false
  // Poppler measurements of printable ASCII in Helvetica and Helvetica Bold, rounded up per 1,000 em.
  // Only these side bearings can exceed the renderer's four-unit padding at supported sizes.
  const leftInk = line.startsWith('j') ? 46 : !heavy && line.startsWith('_') ? 15 : 0
  const rightInk = line.endsWith('f') ? (heavy ? 30 : 35) : !heavy && line.endsWith('r') ? 14 : 0
  const spare = width - advance
  const left = align === 'center' ? spare / 2 : align === 'right' ? spare - 4 : 4
  return left >= size * leftInk / 1000 && spare - left >= size * rightInk / 1000
}

export function senderBlock(input: unknown): TextDesignElement[] | null {
  const lines = returnAddress(input)
  if (!lines || lines.length * 19 > sender.height || !lines.every(line => fits(line, 13, sender.width))) return null
  return lines.map((content, i) => ({
    id: 'return-' + i, type: 'text', name: 'Return address', content, fontSize: 13, fontWeight: 'normal',
    fontFamily: 'arial', x: sender.x, y: sender.y + i * 19, width: sender.width, height: 19, zIndex: i, color: '#111827',
  }))
}

function addressText(copy: string) {
  return ' ' + street({ address_line_1: copy.replace(/\b(\d{5})-\d{4}\b/g, '$1') }) + ' '
}

function senderAddress(card: unknown) {
  const lines = returnAddress(card)
  if (!lines) return null
  // The first lines identify the sender. A name or company may also appear in the artwork.
  const { company } = (card as { contactCardData: { company?: string | null } }).contactCardData
  return addressText(lines.slice(company?.trim() ? 2 : 1).join(' '))
}

export function postcardIssue(input: unknown, senderCard?: unknown) {
  const parsed = layout.safeParse(input)
  if (!parsed.success) return 'Use a landscape 4×6 postcard with solid backgrounds.'
  const { backgrounds, pages } = parsed.data
  if ((backgrounds?.back?.color ?? '#ffffff').toLowerCase() !== '#ffffff') {
    return 'Keep the address side white.'
  }
  const address = senderCard === undefined ? null : senderAddress(senderCard)
  if (senderCard !== undefined && !address) return 'Check the return address before continuing.'
  let frontText = false
  for (const side of ['front','back'] as const) {
    const boxes: z.infer<typeof base>[] = []
    const copy: z.infer<typeof text>[] = []
    for (const item of pages[side]) {
      if (item && typeof item === 'object' && 'hidden' in item && item.hidden === true) continue
      const result = element.safeParse(item)
      if (!result.success) return 'Use static text or simple unrotated shapes for the 4×6 postcard.'
      const el = result.data
      if (el.x < safe.x || el.y < safe.y || el.x + el.width > safe.x + safe.w ||
          el.y + el.height > safe.y + safe.h) return 'Keep artwork at least ¼ inch inside the trimmed edges.'
      if (side === 'back' && reservedBack.some(box => rectsOverlap(box, el))) {
        return 'Move artwork clear of the return address, postage and delivery areas.'
      }
      if (boxes.some(box => rectsOverlap(box, el) || box.id === el.id)) return 'Separate overlapping postcard elements.'
      boxes.push(el)
      if (el.type !== 'text') continue
      if (!fits(el.content, el.fontSize, el.width, el.fontWeight === 'bold' || el.fontWeight === 700, el.textAlign) ||
          el.height < postcardTextHeight(el)) return 'Fit each line of postcard text within its box.'
      if ((el.color ?? '#111827').toLowerCase() === (backgrounds?.[side]?.color ?? '#ffffff').toLowerCase()) {
        return 'Choose a text color that differs from the background.'
      }
      if (side === 'front') frontText = true
      copy.push(el)
    }
    if (address) {
      const printed = copy.sort((a,b) => a.y - b.y || a.x - b.x).map(el => el.content).join(' ')
      if (addressText(printed).includes(address)) {
        return 'Remove the duplicate return address. We add it from your selected contact card.'
      }
    }
  }
  return frontText ? null : 'Add a visible message to the front of the postcard.'
}
