import type { SupabaseClient } from '@supabase/supabase-js'
import { proofPreparationVerified } from '@/lib/fulfillment/proof-preparation'
import { isRedstoneVendor, redstonePreservesRecipients } from '@/lib/fulfillment/redstone-core'
import { confirmedInstructions, hasRecipientFields, recipientCellsSupported, vendorContactEmail } from '@/lib/fulfillment/dispatch-core'
import { postcardIssue } from './postcard-4x6'
import { eligiblePostage, type Finish, type MailingOptions, type PaperStock, type PostageType } from './pricing'
import type { TrustedQuote } from './trusted-checkout'
import { runPreflight } from '@/components/designer/preflight/preflight-rules'
import { specRectsPx, type MailFormatId } from '@/components/designer/mail-spec'

export type PrintProduct = {
  revision: string; vendor: string; channel: 'redstone' | 'email'
  format: MailFormatId; orientation: 'portrait' | 'landscape'
  printerInstructions?: string
  stock: PaperStock; finish: Finish; postage: PostageType; minimum: number; maximum: number
}

// No product has passed B1/B2/B5. A rate, an active vendor or a test payment cannot qualify one.
export const approvedProducts: readonly PrintProduct[] = []

export function matchesProduct(product: PrintProduct, options: MailingOptions, count: number) {
  return !!product.revision && !!product.vendor && confirmedInstructions(product, approvedProducts) &&
    options.serviceLevel === 'full_service' &&
    options.includePostage === true && product.format === options.mailPieceFormat &&
    product.postage === options.postageType && product.stock === options.paperStock &&
    product.finish === options.finish && Number.isSafeInteger(count) && count > 0 &&
    Number.isSafeInteger(product.minimum) && product.minimum > 0 && Number.isSafeInteger(product.maximum) &&
    count >= product.minimum && count <= product.maximum && eligiblePostage(product.postage, count, product.format) &&
    (product.format !== 'postcard_4x6' || product.orientation === 'landscape')
}

// The request does not identify a printer. Never resolve overlapping offers by array order.
export function approvedProduct(options: MailingOptions, count: number) {
  const matches = approvedProducts.filter(p => matchesProduct(p, options, count))
  return matches.length === 1 ? matches[0] : undefined
}

export function isCatalogChoice(product: PrintProduct) {
  return approvedProduct({
    serviceLevel: 'full_service', includePostage: true, mailPieceFormat: product.format,
    postageType: product.postage, paperStock: product.stock, finish: product.finish,
  }, product.minimum) === product
}

export function productionIssue(quote: TrustedQuote, product?: PrintProduct) {
  const doc = quote.snapshot.designAndContent.design.designJson
  const pages = doc.pages as { front?: unknown; back?: unknown } | undefined
  if ((quote.recordCount > 1 || doc.formatId === 'postcard_4x6') && hasRecipientFields(quote.snapshot)) {
    return 'This design personalizes a sample only. Use the same artwork for every recipient.'
  }
  if (!Array.isArray(pages?.front) || !Array.isArray(pages.back) ||
      !pages.front.length && !pages.back.length) return 'Save your artwork before checkout.'
  const options = quote.mailingOptions
  if (!product || !matchesProduct(product, options, quote.recordCount) || product.orientation !== doc.orientation ||
      doc.formatId !== product.format || quote.recordCount !== quote.snapshot.fulfillmentRecipients.length) {
    return 'Printing is unavailable for this order. Keep your draft and review the product options.'
  }
  if (!recipientCellsSupported(quote.snapshot.fulfillmentRecipients)) {
    return 'Recipient data needs review before printing.'
  }
  if (product.channel === 'redstone' && !redstonePreservesRecipients(quote.snapshot.fulfillmentRecipients)) {
    return 'The printer cannot preserve all names and addresses. Have this order reviewed.'
  }
  if (product.format === 'postcard_4x6') return postcardIssue(doc, quote.snapshot.designAndContent.contactCard)
  const front = pages.front.filter(el => el?.hidden !== true), back = pages.back.filter(el => el?.hidden !== true)
  const elements = [...front, ...back]
  if (!elements.length || elements.some(el => !el || !el.id || !['text','image','graphic','postage','qr','table'].includes(el.type) ||
      ![el.x, el.y, el.width, el.height].every(Number.isFinite) || el.width <= 0 || el.height <= 0 ||
      (el.type === 'text' && (typeof el.content !== 'string' || !Number.isFinite(el.fontSize))) ||
      (el.type === 'image' && !el.src))) return 'Review the artwork before checkout.'
  const specRects = specRectsPx(product.format, product.orientation)
  // A layer on the opposite side cannot obscure this one. Back-only
  // address and postage zones must still be checked during order review.
  if (runPreflight(front, { specRects, activePage: 'front' }).length ||
      runPreflight(back, { specRects, activePage: 'back' }).length) {
    return 'Fix the print warnings in your design before checkout.'
  }
  return null
}

export async function approvedPrinter(db: SupabaseClient, product: PrintProduct) {
  // A catalog entry must never open checkout while the supplier hold is unverified.
  if (!proofPreparationVerified()) return false
  const { data, error } = await db.from('vendors').select('id,contact_info')
    .eq('id', product.vendor).eq('is_active', true).contains('vendor_type', ['print']).maybeSingle()
  if (error || !data || isRedstoneVendor(data.contact_info) !== (product.channel === 'redstone')) return false
  return product.channel === 'redstone' || !!vendorContactEmail(data.contact_info)
}
