import sharp from 'sharp'
import type { DesignerDocument, ImageDesignElement } from '@/types/designer'
import { buildTokenContext } from '@/components/designer/tokens/recipient-map'

export const malformedImage = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
export const pixel = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADUlEQVR4nGPQ8En7DwADVAHabOS0XQAAAABJRU5ErkJggg=='
export const testContext = buildTokenContext({
  id: 'sample', firstName: 'Rin', lastName: 'Fiction', addressLine1: '', addressLine2: '',
  city: '', state: 'PA', zipCode: '', company: '', email: '', phone: '',
}, {})

export async function imageData(width: number, height: number, type: 'jpeg' | 'png' = 'png', orientation?: number) {
  let image = sharp({ create: {
    width, height, channels: 4, background: { r: 9, g: 115, b: 152, alpha: 0.6 },
  } })
  if (orientation) image = image.withMetadata({ orientation })
  const bytes = await image.toFormat(type).toBuffer()
  return 'data:image/' + type + ';base64,' + bytes.toString('base64')
}

export function element(src = pixel, overrides: Partial<ImageDesignElement> = {}): ImageDesignElement {
  return { id: 'image-1', name: 'Fictional image', type: 'image', src, x: 20, y: 60, width: 100, height: 100, zIndex: 1, ...overrides }
}

export function sample(front: DesignerDocument['pages']['front'] = [], back: DesignerDocument['pages']['back'] = []): DesignerDocument {
  return {
    templateId: 'example', templateName: 'Image rehearsal', formatId: 'postcard_4x6', orientation: 'landscape',
    pages: { front, back }, updatedAt: '2026-11-01T12:24:36.000Z',
  }
}
