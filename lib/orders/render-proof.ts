import 'server-only'
import type { ProofArtwork } from '@/lib/assets/proof-artwork'
import { senderBlock } from './postcard-4x6'
import { approvedPostcardColor } from './postcard-print'
import { renderDesignToPdf } from '@/app/api/design/preview/_render/pdf-renderer'
import { buildTokenContext } from '@/components/designer/tokens/recipient-map'
import { normalizeProofDocument } from '@/components/designer/design-document'
import type { MailFormatId } from '@/components/designer/mail-spec'
import { resolveProofInputs } from '@/lib/orders/proof-inputs'

export function addReturnAddress(doc: ReturnType<typeof normalizeProofDocument>, input: unknown, monochrome: boolean) {
  if (doc.formatId !== 'postcard_4x6' || doc.orientation !== 'landscape') return doc
  const sender = senderBlock(input)
  if (!sender) return null
  const block = monochrome ? sender.map(line => ({ ...line, color: '#000000' })) : sender
  return { ...doc, pages: { ...doc.pages, back: [...doc.pages.back, ...block] } }
}

/**
 * Render an order's proof PDF from its raw order_state blob: the customer's
 * design and crop marks. Static postcards include the sender only.
 * Shared by the wizard's pre-submit proof and the post-submit order proof.
 */
export async function renderOrderStatePdf(
  orderState: Record<string, unknown>,
  artwork?: ProofArtwork,
): Promise<{ bytes: Uint8Array; formatId: MailFormatId }> {
  const inputs = resolveProofInputs(orderState)
  const doc = normalizeProofDocument(inputs.designState)
  const { formatId, orientation } = doc
  const ctx = buildTokenContext(inputs.recipient, inputs.sender)
  const section = orderState.designAndContent as { contactCard?: unknown } | undefined
  const monochrome = formatId === 'postcard_4x6' && orientation === 'landscape' &&
    orderState.printColor !== undefined && approvedPostcardColor(orderState) === '4/1'
  const proof = addReturnAddress(doc, section?.contactCard ?? orderState.contactCard, monochrome)
  if (!proof) throw new Error('Return address needs review')
  const bytes = await renderDesignToPdf(proof, ctx, formatId, orientation, { addCropMarks: true, artwork })
  return { bytes, formatId }
}
