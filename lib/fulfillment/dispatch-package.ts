import { createHash } from 'node:crypto'
import { recipientSetIssue } from '@/lib/orders/recipient-check'
import { mailingSchema } from '@/lib/orders/mailing-options'
import { approvedPostcardColor, type PostcardColor } from '@/lib/orders/postcard-print'
import { approvedProduct, approvedProducts } from '@/lib/orders/production-check'
import { buildRecipientCsv, confirmedInstructions, hasRecipientFields, recipientCellsSupported, type DispatchableOrder } from './dispatch-core'
import { readRecipientFile } from './recipient-file'
import { buildRedstoneCsv } from './redstone-core'

const sha256 = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex')
const digest = /^[0-9a-f]{64}$/

type PackageInput = {
  order: DispatchableOrder & { postage_type?: string | null; created_by?: string | null }
  proofPath: string
  records: Record<string, unknown>[]
  vendorId?: string
}

// Only the approved, server-saved values may determine production instructions.
// Include a stable piece sequence without adding unverified columns to Redstone's CSV.
export function prepareDispatchPackage({ order, proofPath, records, vendorId }: PackageInput) {
  const state = order.metadata?.order_state
  const approval = state?.approval as { quoteRevision?: string } | undefined
  const quoteRevision = approval?.quoteRevision
  const proofSha256 = (order.metadata as { proof_sha256?: string } | null)?.proof_sha256
  if (!order.created_by || !proofSha256 || !digest.test(proofSha256) ||
      proofPath !== `${order.created_by}/proofs/order-${order.id}-${proofSha256}.pdf` ||
      !quoteRevision || !digest.test(quoteRevision)) {
    throw new Error('Refusing to dispatch without the exact approved proof and quote')
  }
  const options = state?.mailingOptions as Record<string, unknown> | undefined
  const parsed = mailingSchema.safeParse(options)
  if (!parsed.success || !options?.paperStock || !options.finish ||
      parsed.data.serviceLevel !== order.mail_class || parsed.data.postageType !== order.postage_type ||
      records !== state?.fulfillmentRecipients || records.length !== order.record_count ||
      recipientSetIssue(records) || !recipientCellsSupported(records)) {
    throw new Error('Refusing to dispatch changed mailing options or unsupported recipient data')
  }
  // This transport still sends a single flat proof. A local piece review cannot
  // turn the first recipient's sample into multi-recipient artwork.
  if ((records.length > 1 || parsed.data.mailPieceFormat === 'postcard_4x6') && hasRecipientFields(state)) {
    throw new Error('Refusing to package a personalized sample for dispatch')
  }
  const product = approvedProduct(parsed.data, records.length)
  const base = product?.printerInstructions
  if (!product || (vendorId && product.vendor !== vendorId) ||
      !base || !confirmedInstructions(product, approvedProducts)) {
    throw new Error('Refusing to dispatch without confirmed instructions for this printer and product')
  }
  const provider = product.channel
  const printColor: PostcardColor = product.format === 'postcard_4x6' ? approvedPostcardColor(state) : '4/4'
  const instructions = [
    'Proof preparation only. Hold for written approval before printing or mailing.',
    base,
    ...(product.format === 'postcard_4x6' ? [
      `100# dull cover ${printColor}. Print the return address as supplied. Merge recipients from the list. Add postage, indicia and mailing barcodes.`,
    ] : []),
  ].join(' ')
  if (instructions.length > 500 || /\b4\/[14]\b/.test(base)) {
    throw new Error('Review the product instructions before proof preparation')
  }
  const csv = provider === 'redstone' ? buildRedstoneCsv(records) : buildRecipientCsv(records)
  if (!readRecipientFile(provider, records, csv)) {
    throw new Error('Review the mailing file before proof preparation')
  }
  const manifest = {
    purpose: 'proof_preparation', printColor,
    provider, vendorId: product.vendor, recordCount: records.length, quoteRevision,
    proofPath, proofSha256, csvSha256: sha256(csv), productRevision: product.revision,
    format: product.format, orientation: product.orientation, stock: product.stock, finish: product.finish,
    postage: product.postage, service: parsed.data.serviceLevel, printerInstructions: instructions,
  }
  // The package hash plus one-based CSV row identifies a piece across retries.
  // Any change to row order, artwork, quantity or instructions creates a new hash.
  return { csv, manifest: { ...manifest, packageSha256: sha256(JSON.stringify(manifest)) } }
}

export function matchesDispatchManifest(stored: unknown, manifest: ReturnType<typeof prepareDispatchPackage>['manifest']) {
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return false
  return Object.entries(manifest).every(([key, value]) =>
    Object.prototype.hasOwnProperty.call(stored, key) && (stored as Record<string, unknown>)[key] === value)
}

export function verifiedCsv(bytes: Uint8Array, expectedSha256: string) {
  return digest.test(expectedSha256) && sha256(bytes) === expectedSha256
}
