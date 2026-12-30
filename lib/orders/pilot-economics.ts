import { estimatePostcard } from './postcard-costs'

// Historical B4 comparison only. The local pilot includes validation at zero separate fee or credit.
// No customer quote, credit balance, budget reservation or payment uses this model.
export function reviewValidationProposal(submitted: number, qualifyingMailed: number) {
  if (!Number.isSafeInteger(submitted) || submitted < 2 || submitted > 1000 ||
      !Number.isSafeInteger(qualifyingMailed) || qualifyingMailed < 0 || qualifyingMailed > submitted) {
    throw new RangeError('Use 2 to 1,000 submitted addresses and a valid mailed count.')
  }
  const feeCents = submitted < 200 ? 300 : 800
  const creditCents = Math.min(feeCents, qualifyingMailed * 5)
  return { feeCents, creditCents, retainedCents: feeCents - creditCents }
}

type PilotMailing = {
  submitted: number
  mailed: number
  validation: 'completed' | 'failed' | 'reused'
  providerCostCents: number
  validationRefundCents?: number
  mailingRefundCents?: number
}

// One 4 x 6 First Class mailing. Inputs are cumulative totals, never incremental credits.
// Enter the supplier expense independently because the header's billing treatment is unresolved.
export function comparePilotValidation({
  submitted, mailed, validation, providerCostCents, validationRefundCents = 0, mailingRefundCents = 0,
}: PilotMailing) {
  if (!['completed', 'failed', 'reused'].includes(validation) ||
      !Number.isSafeInteger(submitted) || submitted < (validation === 'reused' ? 1 : 2) || submitted > 1000 ||
      !Number.isSafeInteger(mailed) || mailed < 0 || mailed > submitted ||
      (validation === 'failed' && mailed !== 0) || (validation === 'reused' && providerCostCents !== 0)) {
    throw new RangeError('Check the batch, validation outcome and mailed quantity.')
  }
  if ([providerCostCents, validationRefundCents, mailingRefundCents].some(value =>
    value < 0 || !Number.isSafeInteger(value) || !Number.isSafeInteger(value * 10))) {
    throw new RangeError('Use nonnegative whole cents for expenses and refunds.')
  }
  const mailing = mailed ? estimatePostcard('postcard_4x6', mailed, 'first_class').total : null
  const retainedCents = validation === 'completed' ? reviewValidationProposal(submitted, mailed).retainedCents : 0
  if (validationRefundCents > retainedCents || mailingRefundCents > (mailing?.retailCents ?? 0)) {
    throw new RangeError('Reconcile refunds and credits against the original purchases.')
  }
  const result = (validationCents: number) => {
    const customerTotalCents = (mailing?.retailCents ?? 0) - mailingRefundCents + validationCents
    // Refunding a mailed piece does not recover its printing or postage.
    const contributionMills = customerTotalCents * 10 - (mailing?.costMills ?? 0) - providerCostCents * 10
    if (!Number.isSafeInteger(contributionMills)) throw new RangeError('Expenses exceed the supported range.')
    return { customerTotalCents, contributionMills }
  }
  return { proposed: result(retainedCents - validationRefundCents), included: result(0) }
}
