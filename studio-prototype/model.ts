import type { DesignerDocument, DesignElement } from '../types/designer.ts'
import { specRectsPx, DESIGN_PPI } from '../components/designer/mail-spec.ts'

export const revision = 'service-call-back-v1'
const format = 'postcard_4x6'
const orientation = 'landscape'
const { trim, bleed } = specRectsPx(format, orientation)
export const frame = Object.freeze({ width: trim.w, height: trim.h, bleed: -bleed.x, inset: DESIGN_PPI / 4 })
if (frame.width !== 600 || frame.height !== 400 || frame.inset !== 25) {
  throw new Error('Review the postcard layout before using these dimensions.')
}

export const palettes = {
  Lagoon: ['#082F49', '#02645E', '#64CBC5', '#FFB82D', '#ED6639'],
  Citrus: ['#173C32', '#365A28', '#99C060', '#FFC247', '#E4642D'],
  Indigo: ['#1C2851', '#3C448D', '#96AFE6', '#F89C86', '#D66054'],
} as const
Object.values(palettes).forEach(colors => Object.freeze(colors))
Object.freeze(palettes)
export type Fields = {
  business: string
  headline: string
  service: string
  phone: string
  palette: keyof typeof palettes
}
export const original: Readonly<Fields> = Object.freeze({
  business: 'Cypress Air',
  headline: 'Is your AC ready for summer?',
  service: 'Schedule a summer AC check.',
  phone: '407-555-0100',
  palette: 'Lagoon',
})

export class FieldError extends Error {
  field: keyof Fields
  constructor(field: keyof Fields, message: string) {
    super(message)
    this.field = field
  }
}

// Conservative advances, in thousandths of an em. Leave space for glyph bearings.
// This is a local fit estimate. Real printer and proof checks remain separate.
function advance(text: string) {
  let units = 0
  for (const ch of text) {
    if (' !.,:;|ijl\'I'.includes(ch)) units += 350
    else if ('-()[]frt/'.includes(ch)) units += 415
    else if ('MWmw%@&'.includes(ch)) units += 1020
    else if (/[a-z0-9]/.test(ch)) units += 630
    else units += 850
  }
  return units / 1000
}

function fit(role: keyof Fields, text: string, size: number, min: number, lines = 1) {
  if (typeof text !== 'string' || !text.trim()) throw new FieldError(role, 'Enter a value for this field.')
  if (text.length > 140 || !/^[ -~]+$/.test(text) || /[{}]/.test(text)) {
    throw new FieldError(role, 'Use up to 140 printable English keyboard characters without merge fields.')
  }
  if (text.trim() !== text || text.includes('  ')) {
    throw new FieldError(role, 'Use single spaces between words and no leading or trailing spaces.')
  }
  const words = text.split(' ')
  for (let px = size; px >= min; px--) {
    const fits = (line: string) => advance(line) * px <= 341
    if (fits(text)) return { px, parts: [text] }
    if (lines === 2) {
      const options = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')])
      const difference = ([a, b]: string[]) => Math.abs(advance(a) - advance(b))
      const parts = options.filter(pair => pair.every(fits)).sort((a, b) => difference(a) - difference(b))[0]
      if (parts) return { px, parts }
    }
  }
  throw new FieldError(role, lines === 2
    ? 'Shorten the headline to fit two lines at a readable size.'
    : 'Shorten this text to fit one line at a readable size.')
}

export type Snapshot = { fields: Fields, document: DesignerDocument }
const validId = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
export function build(id: string, data: Fields, stamp: string): Snapshot {
  if (typeof id !== 'string' || (id !== 'master' && !validId.test(id))) throw Error('Missing or invalid copy ID.')
  if (typeof stamp !== 'string' || !Number.isFinite(Date.parse(stamp)) || new Date(stamp).toISOString() !== stamp) {
    throw Error('Unknown edit date.')
  }
  if (!data || Object.keys(data).length !== Object.keys(original).length ||
    Object.keys(data).some(key => !Object.hasOwn(original, key))) {
    throw Error('Only the four text fields and the palette can change.')
  }
  const { business, headline, service, phone, palette } = data
  if (typeof palette !== 'string' || !Object.hasOwn(palettes, palette)) throw new FieldError('palette', 'Choose a listed palette.')
  if (typeof phone !== 'string' || !/^\d{3}-\d{3}-\d{4}$/.test(phone)) {
    throw new FieldError('phone', 'Use a fictional number in the format 407-555-0100.')
  }
  const colors = palettes[palette]
  const front: DesignElement[] = []
  function text(role: string, content: string, y: number, height: number, size: number, color: string, bold = true) {
    front.push({
      id: id + '-' + role, name: role, type: 'text', zIndex: front.length,
      x: 32, y, width: 352, height, content, color, fontSize: size,
      fontFamily: 'Arial', fontWeight: bold ? 'bold' : 'normal', lineHeight: 1.2,
    })
  }
  text('Business', business, 33, 47, fit('business', business, 27, 16).px, colors[1])
  const title = fit('headline', headline, 45, 26, 2)
  title.parts.forEach((line, i) => text('Headline ' + (i + 1), line,
    title.parts.length === 1 ? 123 : 91 + i * 64, 63, title.px, colors[0]))
  text('Service', service, 231, 39, fit('service', service, 21, 15).px, colors[0], false)
  text('Phone', 'Call ' + phone, 306, 54, fit('phone', 'Call ' + phone, 34, 25).px, colors[1])

  // Printed shapes never overlap. The white address face has no printable objects.
  const mosaic = ['023', '123', '402', '241', '032', '120']
  mosaic.forEach((row, r) => [...row].forEach((code, col) => {
    front.push({
      id: id + '-tile-' + r + '-' + col, type: 'graphic', name: 'Locked pattern',
      shape: [0, 4, 8, 10, 12, 17].includes(3 * r + col) ? 'rectangle' : 'circle',
      fill: colors[Number(code)], x: 404 + 55 * col, y: 36 + 55 * r, width: 52, height: 52,
      locked: true, zIndex: front.length,
    })
  }))
  const document: DesignerDocument = {
    designId: id, templateId: revision, templateName: 'Service call-back', orientation, formatId: format,
    pages: { front, back: [] }, backgrounds: { front: { color: '#FFFFFF' }, back: { color: '#FFFFFF' } },
    updatedAt: stamp,
  }
  return { fields: { business, headline, service, phone, palette }, document }
}

// A space between keystrokes is normal. Fit only the visible words and leave
// the input (including the caret position) and strict saved document untouched.
export function previewEdit(id: string, fields: Fields, stamp: string) {
  const visible = { ...fields }
  let spacing: 'business' | 'headline' | 'service' | undefined
  for (const key of ['business', 'headline', 'service'] as const) {
    visible[key] = fields[key].replace(/ +/g, ' ').replace(/^ | $/g, '')
    if (visible[key] !== fields[key]) spacing ??= key
  }
  return { snapshot: build(id, visible, stamp), spacing }
}

// The master never comes from browser storage. Return fresh nested structures on every read.
export function master() {
  return build('master', original, '2026-12-29T00:00:00.000Z')
}
export type Copy = { id: string, cursor: number, snapshots: Snapshot[] }
export type Session = { schema: 1, master: string, selected: string, copies: Copy[] }

export function fresh(): Session {
  return { schema: 1, master: revision, selected: 'master', copies: [] }
}

function selectedCopy(state: Session) {
  const copy = state.copies.find(x => x.id === state.selected)
  if (!copy || state.selected === 'master') throw Error('Select an editable copy first.')
  return copy
}
export function current(state: Session): Snapshot {
  if (state.selected === 'master') return master()
  const copy = selectedCopy(state)
  return structuredClone(copy.snapshots[copy.cursor])
}

export type Action = { type: 'start' | 'duplicate' | 'undo' | 'redo' }
  | { type: 'select', id: string } | { type: 'save', fields: Fields }

export function change(before: Session, action: Action): Session {
  const state = structuredClone(before)
  const now = new Date().toISOString()
  const append = (fields: Fields) => {
    const id = crypto.randomUUID()
    state.copies.push({ id, cursor: 0, snapshots: [build(id, fields, now)] })
    return id
  }
  switch (action.type) {
    case 'start':
      if (state.copies.length) throw Error('The initial copies already exist.')
      state.selected = append({ ...original, headline: 'Beat the heat.' })
      append({ ...original, headline: 'Stay cool all summer.', palette: 'Indigo' })
      append({ ...original, headline: 'Ready for an AC check?', palette: 'Citrus' })
      break
    case 'duplicate':
      state.selected = append(current(state).fields)
      break
    case 'select':
      state.selected = action.id
      if (action.id !== 'master') selectedCopy(state)
      break
    case 'undo':
    case 'redo': {
      const copy = selectedCopy(state)
      const cursor = copy.cursor + (action.type === 'undo' ? -1 : 1)
      if (!copy.snapshots[cursor]) throw Error('No further edit in this copy.')
      copy.cursor = cursor
      break
    }
    case 'save': {
      const copy = selectedCopy(state)
      const value = build(copy.id, action.fields, now)
      copy.snapshots = [...copy.snapshots.slice(0, copy.cursor + 1), value]
      copy.cursor++
      break
    }
    default: throw Error('Unknown edit.')
  }
  return state
}
