import { z } from 'zod'
import { CheckoutError } from './checkout-errors'

export const CheckoutMailingOptionsSchema = z.object({
  serviceLevel: z.enum(['full_service', 'ship_processed', 'print_only']),
  mailPieceFormat: z.enum(['postcard_4x6', 'postcard_5x7', 'letter_8_5x11', 'letter_folded'])
    .default('postcard_4x6'),
  paperStock: z.enum(['standard_14pt', 'premium_16pt', 'luxury_18pt']).default('standard_14pt'),
  finish: z.enum(['matte', 'gloss', 'uv_coating']).default('matte'),
  postageType: z.enum(['first_class_forever', 'first_class_discounted', 'standard']).optional(),
  includePostage: z.boolean().default(false),
  shippingAddress: z.object({
    address_line_1: z.string().trim().min(1).max(1024),
    address_line_2: z.string().trim().max(1024).optional(),
    city: z.string().trim().min(1).max(255),
    state: z.string().trim().min(1).max(255),
    zip_code: z.string().trim().min(1).max(32),
    country: z.string().trim().max(100).optional(),
  }).optional(),
}).superRefine((options, context) => {
  if (options.serviceLevel === 'full_service' && (!options.includePostage || !options.postageType)) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: 'Full service requires postage', path: ['postageType'] })
  }
})

const ListSelectionSchema = z.object({
  selectedListId: z.string().uuid().optional(),
  manualRecords: z.array(z.record(z.unknown())).optional(),
  selectedRecords: z.array(z.string()).optional(),
})

/** Read objects without coercing null, arrays, or primitive values into wizard state. */
export function stateObject(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
}

export function resolveCheckoutInput(orderState: Record<string, unknown>) {
  // Every checkout consumer uses this precedence, including persisted metadata.
  const options = CheckoutMailingOptionsSchema.safeParse(
    stateObject(orderState.campaignSettings).mailingOptions ?? orderState.mailingOptions,
  )
  const selection = ListSelectionSchema.safeParse(
    stateObject(orderState.dataAndMapping).listData ?? orderState.listData ?? {},
  )
  if (!options.success || !selection.success) {
    throw new CheckoutError(400, 'Invalid mailing options or mailing-list selection.')
  }

  const validation = stateObject(orderState.addressValidation ?? orderState.accuzipValidation)
  const jobId = z.string().uuid().safeParse(validation.orderId)
  if (!jobId.success) {
    throw new CheckoutError(409, 'Validate the selected addresses before checkout.')
  }
  assertPricedDesignFormat(orderState, options.data)
  return { mailingOptions: options.data, selection: selection.data, validationJobId: jobId.data }
}

function assertPricedDesignFormat(
  state: Record<string, unknown>,
  options: z.infer<typeof CheckoutMailingOptionsSchema>,
): void {
  if (options.serviceLevel === 'print_only') return
  const design = stateObject(stateObject(state.designAndContent).design ?? state.design)
  if (!design.designJson) return
  const format = stateObject(design.designJson).formatId ?? 'letter_8_5x11'
  // Folded letters use the renderer's letter sheet. Unsupported postcard sizes
  // have no approved rate; never silently price them as a smaller postcard.
  const pricedFormat = options.mailPieceFormat === 'letter_folded' ? 'letter_8_5x11' : options.mailPieceFormat
  if (!['postcard_4x6', 'letter_8_5x11'].includes(String(format)) || format !== pricedFormat) {
    throw new CheckoutError(400, 'The design format does not match a supported mailing price.')
  }
}

/** Browser prices are only an outdated-display check, never an input to pricing. */
export function assertDisplayedTotal(amount: unknown, amountCents: number): void {
  if (amount === undefined) return
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0 ||
      Math.abs(amount * 100 - amountCents) > 0.000001) {
    throw new CheckoutError(409, 'The order price changed. Refresh the price before payment.')
  }
}
