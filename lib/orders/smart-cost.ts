import { compatibleKey } from './batch-planner'
import { defaultBatchPolicy } from './batch-policy'
import { estimatePostage } from './postage-estimate'
import type { SmartOrder } from './smart-ready'

export type SmartCosts = {
  setupCents: number | null
  extraTemplateCents: number | null
  qualifications: string[]
}

// Fixture only. Match the independent fictional preparation decision for the
// whole run, never a member's decision, a quantity, or a customer-supplied flag.
export function qualification(orders: SmartOrder[], now: string): string {
  if (process.env.NODE_ENV === 'production') throw Error('Local fixtures only')
  const members = orders.map(item => {
    const { order, submitted, validated, final, evidenceFor, validatedAt, validationRevision } = item
    const { id, tenant, customer, revision, approvedRevision, selection: s } = order
    return JSON.stringify([tenant, customer, id, revision, approvedRevision, evidenceFor,
      compatibleKey(order), s.tracking, s.service, s.quantity, submitted, validated, final,
      validatedAt, validationRevision])
  }).sort()
  return JSON.stringify(['SIM-RUN-QUALIFICATION', now, members])
}

function cents(value: number | null): value is number {
  return value !== null && Number.isSafeInteger(value) && value >= 0 && value <= 1_000_000_000
}

// prepareQueue verifies the individual approvals, timestamps and captures
// before comparing plans. Check the actual group again before totaling it.
function validGroup(orders: SmartOrder[], now: string) {
  if (!orders.length || orders.length > 1000 || !Number.isFinite(Date.parse(now))) return false
  const spec = compatibleKey(orders[0].order)
  const ids = new Set<string>()
  const receipts = new Set<string>()
  let pieces = 0
  for (const item of orders) {
    const { order, submitted, validated, final, receipt } = item
    const { selection: s } = order
    if (order.tenant !== 'SIM-YLS' || ids.has(order.id) || !receipt || receipts.has(receipt)) return false
    if (item.cancelled || item.reserved || order.stage !== 'pending' || !order.mappingVerified ||
        !order.proofApproved || order.approvedRevision !== order.revision ||
        order.writtenApproved || order.portalApproved) return false
    if (!order.captureConfirmed || item.payment !== 'captured' || !cents(item.revenueCents) ||
        !item.revenueCents || item.revenueCents !== item.capturedCents) return false
    if (!Number.isSafeInteger(submitted) || !Number.isSafeInteger(validated) || !Number.isSafeInteger(final) ||
        validated === null || final === null || final < 1 || validated > submitted || final > validated ||
        final !== s.quantity) return false
    if (compatibleKey(order) !== spec || (s.method === 'forever' && s.mailClass !== 'first_class') ||
        (orders.length > 1 && (s.method === 'forever' || s.tracking === 'isolated'))) return false
    ids.add(order.id)
    receipts.add(receipt)
    pieces += final
  }
  return pieces <= 1_000_000
}

const noEstimate = {
  revenueCents: null, setupCents: null, templateCents: null, validationCents: null,
  processingCents: null, otherCents: null, contributionCents: null,
  printCents: null, adjustmentCents: null, postageCents: null, roundingAdjustmentCents: null,
  combinedCents: null, qualified: false, scenario: null,
}

/** Private comparison of already screened fictional 4 × 6 orders. No release action. */
export function costRun(orders: SmartOrder[], costs: SmartCosts, now: string) {
  const issues: string[] = []
  const review: string[] = []
  const unknown = { ...noEstimate, issues, review }
  if (process.env.NODE_ENV === 'production' || !validGroup(orders, now)) {
    issues.push('Verify the current fictional group, approvals, payments and final counts.')
    return unknown
  }
  const { product, printMode, selection: { format, stock, mailClass, method } } = orders[0].order
  if (product !== 'SIM-POSTCARD' || format !== '4x6' || (stock !== '100# dull' && stock !== '100# gloss')) {
    issues.push('Verify the product and stock before estimating this run.')
    return unknown
  }

  const quantity = orders.reduce((sum, item) => sum + item.order.selection.quantity, 0)
  const standard = mailClass === 'standard'
  const target = standard ? defaultBatchPolicy.standardTarget : defaultBatchPolicy.firstClassTarget
  const qualified = quantity >= target && method !== 'forever' && Array.isArray(costs.qualifications) &&
    costs.qualifications.includes(qualification(orders, now))

  // As in postcardPrintCents, read the independent print component when
  // Standard is unresolved. Never budget a different class for these pieces.
  const printOnly = standard && !qualified
  const estimate = estimatePostage(quantity, {
    format, printMode, stock, mailClass: printOnly ? 'first_class' : mailClass,
    eligibility: qualified ? (standard ? 'standard' : 'presort') : 'full_rate',
  })
  if (estimate.status === 'held' || !estimate.print || estimate.combinedCents === null) {
    issues.push('Review the missing print or postage estimate.')
    return unknown
  }
  if (printOnly) {
    issues.push(quantity < target ? 'Standard needs at least 200 final pieces.' :
      'Verify Standard eligibility for this exact run.')
  } else if (!standard && !qualified && quantity >= target && method !== 'forever') {
    review.push('First Class uses full postage until this run qualifies for presort.')
  }
  const combinedCents = printOnly ? null : estimate.combinedCents
  const revenueCents = orders.reduce((sum, item) => sum + item.revenueCents, 0)
  const setupCents = cents(costs.setupCents) ? costs.setupCents : null
  const templateCents = orders.length === 1 ? 0 :
    cents(costs.extraTemplateCents) ? costs.extraTemplateCents * (orders.length - 1) : null
  if (setupCents === null) issues.push('Verify setup cost.')
  if (templateCents === null) issues.push('Verify the cost per extra template.')
  function total(key: 'validationCents' | 'processingCents' | 'otherCents', label: string) {
    let sum = 0
    for (const item of orders) {
      const cost = item[key]
      if (!cents(cost)) {
        issues.push('Verify ' + label + ' costs.')
        return null
      }
      sum += cost
    }
    return sum
  }
  const validationCents = total('validationCents', 'validation')
  const processingCents = total('processingCents', 'processing')
  const otherCents = total('otherCents', 'other variable')

  // Revenue already includes each agreed customer fee. The supplier's print
  // floor and the order-level rounding correction are both in combinedCents.
  const contributionCents = combinedCents === null || setupCents === null || templateCents === null ||
    validationCents === null || processingCents === null || otherCents === null ? null :
    revenueCents - combinedCents - setupCents - templateCents - validationCents - processingCents - otherCents
  return {
    revenueCents, setupCents, templateCents, validationCents, processingCents, otherCents, contributionCents,
    printCents: estimate.print.totalCents, adjustmentCents: estimate.print.minimumAdjustmentCents,
    postageCents: printOnly ? null : estimate.postage.maxCents,
    roundingAdjustmentCents: printOnly ? null : estimate.roundingAdjustmentCents,
    combinedCents, qualified, scenario: printOnly ? null : estimate.scenario, issues, review,
  }
}
