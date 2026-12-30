import { createHash } from 'crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { hasDesignLayout } from '@/components/designer/design-document'
import { toPricingBreakdown } from './pricing-breakdown'
import { calculatePricing, UnavailableFormatError } from './pricing'
import type { ActivePricing } from './pricing-config'
import { selectedMailingSchema } from './mailing-options'
import { evaluateOwnedFinishedJob, extractValidationJobId, type ValidationJobRow } from './validation-job'
import { validationMode } from './accuzip-mode'
import { stripeCheckoutMetadata } from '../payments/intent-metadata'

import { approvedPrinter, approvedProduct, productionIssue } from './production-check'
import { currentOrderSender } from './current-sender'
import { senderBlock } from './postcard-4x6'
import { postcardColor } from './postcard-print'
import { ownedRecipientJob, recipientIssue } from './recipient-check'

type State = Record<string, unknown>
function object(value: unknown): State {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as State : {}
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (value && typeof value === 'object') {
    const row = object(value)
    return '{' + Object.keys(row).filter(k => row[k] !== undefined).sort()
      .map(k => JSON.stringify(k) + ':' + canonical(row[k])).join(',') + '}'
  }
  return JSON.stringify(value) ?? 'null'
}

const fail = (error: string, status = 400) => ({ ok: false as const, status, error })
const designFrom = (state: State) => object(object(state.designAndContent).design ?? state.design)

export function evaluateTrustedCheckout(
  job: ValidationJobRow | null, userId: string, state: State, savedDesign: State,
  mode: ReturnType<typeof validationMode>, config: ActivePricing
) {
  const counted = evaluateOwnedFinishedJob(job, userId)
  if (!counted.ok) return counted
  if (!job || counted.jobId !== extractValidationJobId(state)) return fail('Check the mailing list again.')
  const source = job.column_mapping
  if (!mode || mode !== source?.validationMode) return fail('Run address validation again.', 409)
  const list = object(object(state.dataAndMapping).listData ?? state.listData)
  if ((source.mailingListId ?? null) !== (list.selectedListId ?? null) ||
      (list.totalRecords != null && list.totalRecords !== job.total_records)) {
    return fail('The list changed. Run address validation again.', 409)
  }

  const design = designFrom(state)
  if (!hasDesignLayout(savedDesign) || (savedDesign.designId !== undefined && savedDesign.designId !== design.designId) ||
      canonical(savedDesign) !== canonical(design.designJson)) {
    return fail('Open the designer and save the current artwork again.', 409)
  }
  const format = savedDesign.formatId
  const campaign = object(state.campaignSettings)
  const schedule = object(campaign.campaignOptions ?? state.campaignOptions)
  if (schedule.isRepeating || schedule.isSplitCampaign || schedule.scheduledStartDate) {
    return fail('Only a single immediate mailing is available.')
  }
  const parsed = selectedMailingSchema.safeParse(campaign.mailingOptions ?? state.mailingOptions)
  if (!parsed.success) return fail('Check your mailing options.')
  const options = parsed.data
  if (options.mailPieceFormat !== format) return fail('The mailing size must match the design.')
  if (options.serviceLevel === 'full_service' && (!options.includePostage || !options.postageType)) {
    return fail('Select postage for full service.')
  }
  const shipping = options.shippingAddress
  if (options.serviceLevel === 'ship_processed' &&
      (!shipping?.address_line_1 || !shipping.city || !shipping.state || !shipping.zip_code)) {
    return fail('Complete the shipping address.')
  }
  if (options.serviceLevel !== 'full_service') {
    options.includePostage = false
    delete options.postageType
  }
  const product = approvedProduct(options, counted.recordCount)
  const rates = config.forProduct(product, counted.recordCount)
  if (!rates) return fail('This printing combination is unavailable. Keep your draft.', 409)
  let price
  try {
    price = calculatePricing(options, counted.recordCount, rates)
  } catch (err) {
    if (err instanceof UnavailableFormatError) return fail(err.message, 409)
    throw err
  }
  const amountCents = Math.round(price.total * 100)
  if (!Number.isSafeInteger(amountCents) || amountCents < 50) return fail('This order cannot be priced.')
  const contactCard = object(state.designAndContent).contactCard ?? state.contactCard
  const recipients = counted.recipients
  const designSelection = { designId: design.designId, designJson: savedDesign }
  const campaignOptions = { isSplitCampaign: false, isRepeating: false }
  const campaignSettings = { mailingOptions: options, campaignOptions }
  const validation = {
    orderId: counted.jobId, totalRecords: counted.totalRecords, deliverableRecords: counted.recordCount,
    undeliverableRecords: counted.totalRecords - counted.recordCount, validationMode: mode,
  }
  // Only server-loaded rows and artwork may reach the proof renderer or print vendor.
  const content = {
    ...(format === 'postcard_4x6' ? { printColor: postcardColor(savedDesign) } : {}),
    designAndContent: { design: designSelection, contactCard }, campaignSettings,
    accuzipValidation: validation, fulfillmentRecipients: recipients,
  }
  const quoteRevision = createHash('sha256').update(canonical({ userId, content, price, product })).digest('hex')
  const pricing = { ...toPricingBreakdown(price), quoteRevision, recordCount: counted.recordCount }
  const snapshot = {
    ...content, mailingOptions: options, campaignOptions, pricing, addressValidation: validation,
    listData: { selectedListId: source.mailingListId, totalRecords: counted.totalRecords },
  }
  const pricingInputs = {
    orderType: 'direct_mail' as const, serviceLevel: options.serviceLevel, recordCount: counted.recordCount,
    mailPieceFormat: format, paperStock: options.paperStock, finish: options.finish,
    postageType: options.postageType ?? '', postageIncluded: options.includePostage,
    serverTotal: price.total.toFixed(2), quoteRevision,
  }
  return { ok: true as const, product, total: price.total, amountCents, pricing, snapshot, quoteRevision,
    recordCount: counted.recordCount, jobId: counted.jobId, mailingOptions: options, pricingInputs }
}

export type TrustedQuote = Extract<ReturnType<typeof evaluateTrustedCheckout>, { ok: true }>

export async function loadTrustedCheckout(
  db: SupabaseClient, userId: string, state: State, config: ActivePricing, requireApproval = true, storedOrder = false
) {
  const jobId = extractValidationJobId(state)
  const designId = z.string().uuid().safeParse(designFrom(state).designId)
  if (!jobId || !designId.success) return fail('Validate your recipients and save your design.')
  const [job, design] = await Promise.all([
    ownedRecipientJob(db, userId, jobId),
    db.from('saved_designs').select('design_data').eq('id', designId.data).eq('user_id', userId).maybeSingle(),
  ])
  if (job.error || design.error) return fail('Could not load order details.', 503)
  if (!job.data) return fail('Check the mailing list again.', 409)
  if (!design.data) return fail('Your saved design was not found.', 404)
  // Compare both sender shapes by owner and printable fields. A label or
  // default change alone does not alter a return address.
  const sender = await currentOrderSender(db, userId, state)
  if (!sender || (design.data.design_data?.formatId === 'postcard_4x6' && !senderBlock(sender))) {
    return fail('Check the current sender and return address before continuing.', 409)
  }
  const checked = { ...state, designAndContent: { design: designFrom(state), contactCard: sender } }
  const result = evaluateTrustedCheckout(job.data, userId, checked, object(design.data.design_data), validationMode(), config)
  if (!result.ok) return result
  if (storedOrder && result.snapshot.printColor && state.printColor !== result.snapshot.printColor) {
    return fail('The postcard print color changed. Review the original order before continuing.', 409)
  }
  const { product } = result
  const issue = productionIssue(result, product)
  if (issue) return fail(issue, 409)
  if (!product || !await approvedPrinter(db, product)) return fail('Printing is unavailable. Keep your draft.', 409)
  const recipients = await recipientIssue(db, userId, state, job.data, result.snapshot.fulfillmentRecipients, storedOrder)
  if (recipients) return fail(recipients, 409)
  if (!requireApproval) return result
  const approval = object(state.approval)
  if (approval.designLocked !== true || approval.termsAccepted !== true || approval.quoteRevision !== result.quoteRevision) {
    return fail('Review the current proof and price before payment.', 409)
  }
  // A submitted order has a separate, immutable production proof. Its original
  // checkout sample may have expired long before a later capture or handoff.
  if (storedOrder) return result
  const { verifiedSample, reviewAgain } = await import('./checkout-review')
  const review = await verifiedSample(db, userId, state, result)
  if (!review) return fail(reviewAgain, 409)
  return { ...result, review }
}

export function checkoutPaymentError(
  payment: { amount: number; currency: string; capture_method: string; metadata: Record<string, string> },
  quote: TrustedQuote, userId: string
) {
  const metadata = payment.metadata
  if (metadata.user_id !== userId) return fail('Payment does not belong to this account.', 403)
  if (payment.currency !== 'usd' || payment.capture_method !== 'manual' || payment.amount !== quote.amountCents) {
    return fail('Payment does not match the order total.', 402)
  }
  const expected = stripeCheckoutMetadata(userId, quote.pricingInputs)
  if (metadata.order_id || Object.keys(expected).some(key => (metadata[key] ?? '') !== expected[key])) {
    return fail('The order changed or payment was already used. Review your order.', 409)
  }
  return null
}
