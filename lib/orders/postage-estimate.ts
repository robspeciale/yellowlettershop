import { z } from 'zod'
import type { MailPieceFormat } from '@/lib/orders/pricing'

// Private estimates for fictional orders only. This module has no checkout or supplier adapter.
// dev-docs/redstone-requirements.md#postage-reconciliation, corrected December 21.
export const postageOptionsSchema = z.object({
  format: z.string().min(1).max(48),
  mailClass: z.enum(['first_class', 'standard']),
  eligibility: z.enum(['full_rate', 'presort', 'standard', 'letter_like_presort', 'letter_cap', 'unknown']),
  printMode: z.enum(['4/4', '4/1', '1/1']).optional(),
  stock: z.enum(['100# dull', '100# gloss']).optional(),
}).strict()

export type PostageOptions = z.infer<typeof postageOptionsSchema>

// Every rate is in ten-thousandths of a dollar. Do not round per piece, group or ZIP.
const cardRates = {
  postcard_4x6: 1350,
  postcard_5x7: 1450,
  postcard_6x9: 1550,
  postcard_6x11: 1700,
} as const
type Card = keyof typeof cardRates
type Format = MailPieceFormat | 'postcard_3.5x5'

export function formatFor(label: string): Format | null {
  if (label === 'letter_folded' || label === 'letter_8_5x11') return label
  const size = label.trim().match(/^(?:postcard_)?(3\.5|4|4\.25|5|6) *[xX×] *(5|6|7|9|11)$/)
  if (!size) return null
  switch (size[1] + 'x' + size[2]) {
    case '3.5x5': return 'postcard_3.5x5' // Postage evidence only. No print quote.
    case '4.25x6':
    case '4x6': return 'postcard_4x6'
    case '5x7': return 'postcard_5x7'
    case '6x9': return 'postcard_6x9'
    case '6x11': return 'postcard_6x11'
    default: return null
  }
}

function cents(amount: number) {
  return Math.floor((amount + 50) / 100)
}

function printEstimate(quantity: number, format: Card, options: PostageOptions) {
  const unit = cardRates[format]
  const subtotal = quantity * unit
  const total = quantity < 250 ? Math.max(500000, subtotal) : subtotal
  return {
    stock: options.stock ?? '100# dull',
    printMode: options.printMode ?? null,
    unitTenThousandths: unit,
    subtotalTenThousandths: subtotal,
    minimumAdjustmentTenThousandths: total - subtotal,
    subtotalCents: cents(subtotal),
    // The two displayed print lines must always add to exactly the print total.
    minimumAdjustmentCents: cents(total) - cents(subtotal),
    totalCents: cents(total),
  }
}

function hold(reason: string) {
  return { status: 'held' as const, reason }
}

function rate(min: number | null, max: number, scenario: string, review: string[] = []) {
  return { status: 'estimate' as const, min, max, scenario, review }
}

function rateFor(format: Format, quantity: number, options: PostageOptions) {
  const { mailClass, eligibility } = options
  if (format === 'letter_folded' || format === 'letter_8_5x11') {
    if (eligibility !== 'letter_cap' || options.printMode || options.stock) return hold('check-letter-options')
    return rate(null, mailClass === 'standard' ? 4700 : 8200, 'letter-cap', ['confirm-letter-eligibility'])
  }

  const oversized = format === 'postcard_6x11'
  if (mailClass === 'standard') {
    if (oversized) return hold('confirm-6x11-standard')
    if (quantity < 200) return hold('standard-below-200')
    if (eligibility !== 'standard') return hold('confirm-standard-eligibility')
    return rate(3958, 4670, 'standard')
  }

  if (eligibility === 'full_rate' || eligibility === 'unknown') {
    // Unknown qualification never earns a discount. Offer only a flagged same-class scenario.
    const full = oversized ? 8200 : 6500
    return rate(full, full, 'full-or-nonpresort', eligibility === 'unknown' ? ['confirm-first-class-eligibility'] : [])
  }
  if (oversized) {
    // Only an explicit per-job assumption can select this range. No small-card threshold applies.
    if (eligibility !== 'letter_like_presort') return hold('confirm-6x11-presort')
    return rate(6210, 7070, 'letter-like-presort', ['confirm-6x11-thresholds'])
  }
  if (eligibility !== 'presort') return hold('check-first-class-options')
  if (quantity < 500) return hold('presort-below-500')
  return rate(4530, 4950, 'first-class-presort')
}

/** Use a fresh final piece count and independent eligibility assumptions for each mailing revision.
 *  'letter_like_presort' requires specific evidence for this 6 × 11 job.
 *  'letter_cap' budgets postage alone. Other fees and customer prices are always excluded.
 */
export function estimatePostage(quantity: number, options: PostageOptions) {
  // Keep the private simulation and its rate table out of the production client.
  if (process.env.NODE_ENV === 'production') return hold('simulation-only')
  // Guard even the largest combined unit amount and the half-cent used for rounding.
  if (!Number.isSafeInteger(quantity) || quantity < 1 || !Number.isSafeInteger(quantity * 9900 + 50)) {
    return hold('invalid-quantity')
  }
  const parsed = postageOptionsSchema.safeParse(options)
  if (!parsed.success) return hold('invalid-options')
  const requested = parsed.data
  const format = formatFor(requested.format)
  if (!format) return hold('unsupported-format')
  const result = rateFor(format, quantity, requested)
  if (result.status === 'held') return result

  const print = format === 'letter_folded' || format === 'letter_8_5x11' || format === 'postcard_3.5x5'
    ? null : printEstimate(quantity, format, requested)
  const lower = result.min === null ? null : result.min * quantity
  const upper = result.max * quantity
  const printAmount = print && print.subtotalTenThousandths + print.minimumAdjustmentTenThousandths
  const combinedCents = printAmount === null ? null : cents(printAmount + upper)
  return {
    status: 'estimate' as const,
    label: 'Private estimate pending Redstone confirmation',
    source: result.scenario === 'letter-cap' ? 'Rob, letter postage caps' : 'Redstone, corrected postcard schedule',
    sourceDate: '2026-12-21',
    originalFormat: requested.format, format, quantity,
    mailClass: requested.mailClass, eligibility: requested.eligibility,
    scenario: result.scenario,
    review: print ? result.review : [...result.review, 'print-cost-unknown'],
    postage: {
      minUnitTenThousandths: result.min, maxUnitTenThousandths: result.max,
      minTenThousandths: lower, maxTenThousandths: upper,
      minCents: lower === null ? null : cents(lower), maxCents: cents(upper),
    },
    print,
    otherFeesCents: null,
    combinedCents,
    // The combined budget rounds once. Rounded display lines can differ by one cent.
    roundingAdjustmentCents: print && combinedCents !== null ? combinedCents - print.totalCents - cents(upper) : null,
  }
}

export type PostageEstimate = ReturnType<typeof estimatePostage>
