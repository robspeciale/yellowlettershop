import { z } from 'zod'
import type { OrderState } from '@/types/orders'
import { selectedMailingSchema, completeAddress } from './mailing-options'
import { hasMailingSelection, hasSavedArtwork, hasSavedSender, hasValidation } from './wizard-state'

// Send only the fields that select a rate. No address, recipient or artwork
// belongs in this request. A missing stock or finish is never a selection.
const optionsSchema = selectedMailingSchema.omit({ shippingAddress: true }).extend({
  serviceLevel: z.literal('full_service'),
  includePostage: z.literal(true),
  postageType: selectedMailingSchema.shape.postageType.unwrap(),
})
const orientation = z.enum(['portrait', 'landscape'])
const count = z.number().int().safe().positive()
export const estimateRequestSchema = z.object({
  requestId: z.string().uuid(),
  orientation,
  recordCount: count,
  mailingOptions: optionsSchema.strict(),
}).strict()
export type EstimateRequest = z.infer<typeof estimateRequestSchema>

export function estimateInputs(state: OrderState) {
  const job = state.accuzipValidation ?? state.addressValidation
  const design = state.designAndContent?.design ?? state.design
  const options = state.campaignSettings?.mailingOptions ?? state.mailingOptions
  if (!hasValidation(state) || !job) {
    return { issue: 'Return to Address Validation and check the current mailing quantity.' }
  }
  if (!hasSavedArtwork(state) || !hasSavedSender(state)) {
    return { issue: 'Return to Design & Content to select a sender and a saved design.' }
  }
  if (!options || options.serviceLevel !== 'full_service') return { issue: 'Choose full service for an estimate.' }
  if (options.mailPieceFormat !== design?.designJson?.formatId) {
    return { issue: 'The mailing size must match the saved design.' }
  }
  if (!options.paperStock || !options.finish) return { issue: 'Choose your paper stock and finish for a new estimate.' }
  if (!hasMailingSelection(state)) {
    return { issue: 'Check your paper, finish and postage for the current number of deliverable pieces.' }
  }
  const paper = optionsSchema.safeParse(options)
  const direction = orientation.safeParse(design?.designJson?.orientation)
  if (!paper.success || !direction.success) return { issue: 'Check your paper, finish and saved design.' }
  const addressReady = completeAddress(options.shippingAddress)
  return {
    input: { recordCount: job.deliverableRecords, orientation: direction.data, mailingOptions: paper.data },
    addressReady,
  }
}

function cents(dollars: number) {
  return Math.round(dollars * 100)
}
const amount = z.number().finite().nonnegative().refine(value =>
  Number.isSafeInteger(cents(value)) && cents(value) / 100 === value)
const positiveAmount = amount.refine(value => value > 0)
const replySchema = z.object({
  requestId: z.string().uuid(), selection: optionsSchema.extend({ orientation }).strict(),
  recordCount: count, printing: positiveAmount, postage: positiveAmount, shipping: z.null(),
  discount: positiveAmount.nullable(), total: positiveAmount, pricePerPiece: z.number().finite().positive(),
  breakdown: z.object({
    printingDetails: z.object({
      baseFormat: z.string(), baseCost: positiveAmount, paperUpcharge: amount, finishUpcharge: amount,
    }).strict(),
    volumeDiscount: z.object({
      tier: count, maximum: count.optional(), percentage: z.number().int().min(0).max(100),
    }).strict().nullable(),
  }).strict(),
}).strict()

// The server chooses the active rates. Check the returned items against the
// same order-level cents arithmetic as calculatePricing, without assuming a rate.
export function checkedEstimate(value: unknown, request: EstimateRequest) {
  const reply = replySchema.safeParse(value)
  if (!reply.success) return
  const { requestId, recordCount, selection, ...price } = reply.data
  const options = request.mailingOptions
  const { printingDetails: print, volumeDiscount: tier } = price.breakdown
  if (requestId !== request.requestId || recordCount !== request.recordCount ||
    print.baseFormat !== options.mailPieceFormat || selection.orientation !== request.orientation ||
    selection.mailPieceFormat !== options.mailPieceFormat || selection.paperStock !== options.paperStock ||
    selection.finish !== options.finish || selection.postageType !== options.postageType) return
  if (tier && (recordCount < tier.tier || (tier.maximum !== undefined && recordCount > tier.maximum))) return
  const printing = (cents(print.baseCost) + cents(print.paperUpcharge) + cents(print.finishUpcharge)) * recordCount
  const postage = cents(price.postage)
  const scaled = printing * (tier?.percentage ?? 0)
  const discount = Math.floor(scaled / 100)
  if (!Number.isSafeInteger(scaled) || !Number.isSafeInteger(printing + postage) ||
    cents(price.printing) !== printing || postage % recordCount !== 0 ||
    cents(price.discount ?? 0) !== discount || cents(price.total) !== printing + postage - discount ||
    price.pricePerPiece !== price.total / recordCount) return
  return { ...price, recordCount }
}
