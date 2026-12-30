import { POSTCARD_BULK_MINIMUM, type MailPieceFormat } from './pricing'

type Postcard = Extract<MailPieceFormat, `postcard_${string}`>
type MailClass = 'first_class' | 'standard'

// Private P0.9 estimates only. Keep these outside customer quotes and payment metadata.
// Profit/Loss Breakdown rows 35–121, checked 2026-12-15. One mill = $0.001.
const tiers = [1, POSTCARD_BULK_MINIMUM, 500, 750, 1000, 2500, 5000, 10000] as const
const rates = {
  postcard_4x6: {
    printMills: 135, firstClassMills: 460,
    first_class: [125, 91, 88, 84, 76, 75, 72, 70],
    standard: [125, 92, 89, 85, 77, 76, 73, 71],
  },
  postcard_5x7: {
    printMills: 145, firstClassMills: 495,
    first_class: [127, 98, 95, 91, 82, 81, 78, 76],
    standard: [127, 94, 91, 87, 78, 77, 74, 72],
  },
  postcard_6x9: {
    printMills: 155, firstClassMills: 495,
    first_class: [128, 99, 96, 92, 83, 82, 79, 77],
    standard: [128, 95, 92, 88, 79, 78, 75, 74],
  },
  postcard_6x11: {
    printMills: 170, firstClassMills: 495,
    first_class: [131, 101, 99, 94, 85, 84, 81, 79],
    standard: [131, 97, 94, 90, 81, 80, 77, 75],
  },
} as const

/** Base non-gloss cards. Contribution excludes processing, validation, fees and overhead. */
export function estimatePostcard(format: Postcard, quantity: number, requested: MailClass) {
  if (!Object.hasOwn(rates, format) || !Number.isSafeInteger(quantity) || quantity < 1 ||
      (requested !== 'first_class' && requested !== 'standard')) {
    throw new RangeError('Invalid postcard size, quantity or mail class.')
  }
  const rate = rates[format]
  const smallRun = quantity < POSTCARD_BULK_MINIMUM
  const mailClass = smallRun ? 'first_class' : requested
  const tier = tiers.filter(min => min <= quantity).length - 1
  const retailCents = rate[mailClass][tier]
  // Reproduce the actual profit formulas. Only the 4×6 table uses Q (retail postage)
  // in its first tier. Larger small runs and oversized First Class need review.
  const postageMills = smallRun && format === 'postcard_4x6'
    ? 650 : mailClass === 'standard' ? 467 : rate.firstClassMills
  const needsPostageReview = (smallRun && format !== 'postcard_4x6') ||
    (format === 'postcard_6x11' && mailClass === 'first_class')
  const costMills = rate.printMills + postageMills
  const contributionMills = retailCents * 10 - costMills
  if (!Number.isSafeInteger(quantity * retailCents * 10)) throw new RangeError('Quantity too large.')
  return {
    format, quantity, mailClass, finish: 'non-gloss' as const, needsPostageReview,
    unit: { retailCents, printMills: rate.printMills, postageMills, costMills, contributionMills },
    total: { retailCents: retailCents * quantity, costMills: costMills * quantity,
      contributionMills: contributionMills * quantity },
    grossMargin: contributionMills / (retailCents * 10),
  }
}
