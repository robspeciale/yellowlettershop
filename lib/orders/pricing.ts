// Pricing. ALL rate values — these defaults and pricing_config.unit_amount —
// are CENTS per piece (45 = $0.45 postcard print, 73 = $0.73 Forever stamp,
// shipping base 1500 = $15.00). Divide by 100 exactly once, at the dollars
// conversion below. The previous divisor (1000, "each unit = $0.001") priced
// every order 10× under — a 1-piece postcard totalled $0.12 and Stripe
// rejected it as amount_too_small; at volume it silently undercharged.
// Server orders use only active pricing_config rows. These historical defaults
// are for standalone calculations. Never fill a missing order rate with one.

export type MailPieceFormat = 'postcard_6x9' | 'postcard_6x11' | 'postcard_4x6' | 'postcard_5x7' | 'letter_8_5x11' | 'letter_folded'
export type PaperStock = 'standard_14pt' | 'premium_16pt' | 'luxury_18pt'
export type Finish = 'matte' | 'gloss' | 'uv_coating'
export type PostageType = 'first_class_forever' | 'first_class_discounted' | 'standard'

export interface PricingConfig {
  printing: Partial<Record<MailPieceFormat, number>>
  paperStock: Partial<Record<PaperStock, number>>
  finish: Partial<Record<Finish, number>>
  postage: Partial<Record<PostageType, number>>
  shipping: {
    ship_processed?: { base: number; perPiece: number }
    full_service: { base: number; perPiece: number }
  }
  volumeDiscounts: { minQuantity: number; maxQuantity?: number; percentage: number }[]
}

export const DEFAULT_PRICING: PricingConfig = {
  printing: {
    postcard_4x6: 45,
    postcard_5x7: 65,
    letter_8_5x11: 75,
    letter_folded: 95,
  },
  paperStock: {
    standard_14pt: 0,
    premium_16pt: 5,
    luxury_18pt: 10,
  },
  finish: {
    matte: 0,
    gloss: 2,
    uv_coating: 5,
  },
  postage: {
    first_class_forever: 73,
    first_class_discounted: 60,
    standard: 25,
  },
  shipping: {
    ship_processed: { base: 1500, perPiece: 2 },
    full_service: { base: 0, perPiece: 0 },
  },
  volumeDiscounts: [
    { minQuantity: 5000, percentage: 10 },
    { minQuantity: 2500, percentage: 7 },
    { minQuantity: 1000, percentage: 5 },
    { minQuantity: 500, percentage: 3 },
  ],
}

export type MailingOptions = {
  serviceLevel: 'full_service' | 'ship_processed' | 'print_only'
  mailPieceFormat?: MailPieceFormat
  paperStock?: PaperStock
  finish?: Finish
  postageType?: PostageType
  includePostage?: boolean
}

export type PricingResult = {
  printing: number
  postage: number | null
  shipping: number | null
  discount: number | null
  total: number
  recordCount: number
  pricePerPiece: number
  breakdown: {
    printingDetails: {
      baseFormat: string | undefined
      baseCost: number
      paperUpcharge: number
      finishUpcharge: number
    }
    volumeDiscount: { tier: number; maximum?: number; percentage: number } | null
  }
}

const UNIT = 100 // cents → dollars divisor
const DISC = 100 // discount cents → dollars divisor

export class UnavailableFormatError extends Error {
  constructor(message = 'No active price for this size. Choose another size in the designer.') {
    super(message)
  }
}

export const POSTCARD_BULK_MINIMUM = 250

export function bulkPostageMinimum(format?: MailPieceFormat) {
  switch (format) {
    case 'postcard_4x6':
    case 'postcard_5x7':
    case 'postcard_6x9':
    case 'postcard_6x11':
      return POSTCARD_BULK_MINIMUM
    case 'letter_8_5x11':
    case 'letter_folded':
      return 200
    default:
      return null
  }
}

export function eligiblePostage(postage: PostageType | undefined, quantity: number, format: MailPieceFormat | undefined) {
  const minimum = bulkPostageMinimum(format)
  if (!minimum || !Number.isSafeInteger(quantity) || quantity < 1) return false
  return postage === 'first_class_forever' ||
    (quantity >= minimum && (postage === 'first_class_discounted' || postage === 'standard'))
}

export function calculatePricing(
  opts: MailingOptions,
  recordCount: number,
  config: PricingConfig = DEFAULT_PRICING
): PricingResult {
  let postageUnits = 0
  let shippingUnits = 0
  let discountUnits = 0

  if (!Number.isSafeInteger(recordCount) || recordCount <= 0) {
    throw new UnavailableFormatError('Check the order quantity.')
  }
  const fileOnly = opts.serviceLevel === 'print_only'
  const formatCost = fileOnly ? 0 : opts.mailPieceFormat && config.printing[opts.mailPieceFormat]
  if (typeof formatCost !== 'number' || !Number.isSafeInteger(formatCost) || (!fileOnly && formatCost <= 0)) {
    throw new UnavailableFormatError()
  }
  const paperCost = fileOnly ? 0 : config.paperStock[opts.paperStock ?? 'standard_14pt']
  const finishCost = fileOnly ? 0 : config.finish[opts.finish ?? 'matte']
  if (paperCost == null || finishCost == null || !Number.isSafeInteger(paperCost) ||
      !Number.isSafeInteger(finishCost) || paperCost < 0 || finishCost < 0) {
    throw new UnavailableFormatError('Check the paper and finish prices.')
  }
  const printingUnits = fileOnly ? 2500 : (formatCost + paperCost + finishCost) * recordCount

  if (opts.serviceLevel === 'full_service' && opts.includePostage) {
    const rate = opts.postageType && config.postage[opts.postageType]
    if (!eligiblePostage(opts.postageType, recordCount, opts.mailPieceFormat) || rate == null || !Number.isSafeInteger(rate) || rate <= 0) {
      throw new UnavailableFormatError('Select available postage for this quantity.')
    }
    postageUnits = rate * recordCount
  }

  if (opts.serviceLevel === 'ship_processed') {
    const s = config.shipping.ship_processed
    if (!s) throw new UnavailableFormatError('Check the shipping price.')
    shippingUnits = s.base + s.perPiece * recordCount
  }

  const tier = config.volumeDiscounts.find(t => recordCount >= t.minQuantity &&
    (t.maxQuantity === undefined || recordCount <= t.maxQuantity))
  if (!Number.isSafeInteger(printingUnits + postageUnits + shippingUnits) ||
      (tier && !Number.isSafeInteger(printingUnits * tier.percentage))) {
    throw new UnavailableFormatError('Check the order quantity and prices.')
  }
  if (tier && printingUnits > 0) {
    discountUnits = Math.floor(printingUnits * tier.percentage / 100)
  }

  // Convert to dollars: printing/postage/shipping use UNIT divisor,
  // discount uses DISC divisor (per spec: floor(printingUnits * rate) / 100).
  const printingDollars = printingUnits / UNIT
  const postageDollars = postageUnits > 0 ? postageUnits / UNIT : null
  const shippingDollars = shippingUnits > 0 ? shippingUnits / UNIT : null
  const discountDollars = discountUnits > 0 ? discountUnits / DISC : null

  const totalDollars =
    (printingUnits + postageUnits + shippingUnits - discountUnits) / UNIT

  return {
    printing: printingDollars,
    postage: postageDollars,
    shipping: shippingDollars,
    discount: discountDollars,
    total: totalDollars,
    recordCount,
    pricePerPiece: totalDollars / recordCount,
    breakdown: {
      printingDetails: {
        baseFormat: opts.mailPieceFormat,
        baseCost: formatCost / UNIT,
        paperUpcharge: paperCost / UNIT,
        finishUpcharge: finishCost / UNIT,
      },
      volumeDiscount: tier ? { tier: tier.minQuantity, maximum: tier.maxQuantity, percentage: tier.percentage } : null,
    },
  }
}
