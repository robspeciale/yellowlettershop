import type { DesignerDocument } from '@/types/designer'
import { isMailFormatId, isMailOrientation, type MailFormatId } from '@/components/designer/mail-spec'

export type DesignProduct = { format: MailFormatId; orientation: 'portrait' | 'landscape' }

export function initialDesign(saved: DesignerDocument | undefined, first: DesignProduct | null): DesignerDocument | null {
  if (saved) return saved
  if (!first || !isMailFormatId(first.format) || !isMailOrientation(first.orientation)) return null
  return {
    templateId: 'blank', templateName: 'New design', formatId: first.format,
    orientation: first.orientation, pages: { front: [], back: [] }, updatedAt: new Date().toISOString(),
  }
}
