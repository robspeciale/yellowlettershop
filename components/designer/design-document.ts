import type { DesignElement, DesignerDocument } from '@/types/designer'
import { designGeometry, InvalidArtwork, isMailFormatId, isMailOrientation, type MailFormatId } from './mail-spec'

function object(input: unknown): input is Record<string, unknown> {
  return Boolean(input && typeof input === 'object' && !Array.isArray(input))
}

function elements(input: unknown): input is DesignElement[] {
  return Array.isArray(input) && input.every(object)
}

export function hasBothPages(input: unknown): input is DesignerDocument['pages'] {
  return object(input) && elements(input.front) && elements(input.back) &&
    Object.keys(input).every(side => side === 'front' || side === 'back')
}

// This checks the shape needed to save or revisit the design. Only the
// existing server preflight can qualify its content for a print product.
export function hasDesignLayout(input: unknown): input is DesignerDocument & { formatId: MailFormatId } {
  return object(input) && isMailFormatId(input.formatId) && isMailOrientation(input.orientation) &&
    hasBothPages(input.pages) && !('elements' in input)
}

export function normalizeProofDocument(input: unknown, request?: object): DesignerDocument & { formatId: MailFormatId } {
  if (!object(input)) throw new InvalidArtwork('Missing design.')
  const geometry = designGeometry(input, request)
  if ('pages' in input) {
    if (!hasBothPages(input.pages) || 'elements' in input) {
      throw new InvalidArtwork('Review the front and back of your design.')
    }
    return { ...input as unknown as DesignerDocument, ...geometry }
  }
  if (!elements(input.elements)) throw new InvalidArtwork('Missing artwork.')
  return {
    templateId: 'legacy', templateName: 'Legacy',
    ...geometry, pages: { front: input.elements, back: [] },
    // Preserve both sides for the same validation as a current document.
    ...('backgrounds' in input ? { backgrounds: input.backgrounds as DesignerDocument['backgrounds'] } : {}),
    updatedAt: new Date().toISOString(),
  }
}
