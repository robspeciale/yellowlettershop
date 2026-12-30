import { z } from 'zod'
import { estimatePostcard } from './postcard-costs'
import { headerRows, pilotProcessingCents } from './accuzip-pricing'

// P0.4 / B4. Local 4 x 6 rehearsal only. None of these limits grants spending authority.
export const pilotValidationPolicy = Object.freeze({
  included:true, pilotOpen:false, standalone:false, separateCredits:false, paidValidation:false,
  freeMonthStarted:false, feeCents:0, creditCents:0,
  maxBatches:5, budgetCents:2000, minFresh:2, maxFresh:1000, maxPerDraft:1, headerRows,
} as const)

/** Gate eligibility separately from header-inclusive processing cost. */
export function estimateValidationCents(rows:number):number | null {
  const { minFresh, maxFresh } = pilotValidationPolicy
  if (!Number.isSafeInteger(rows) || rows < minFresh || rows > maxFresh) return null
  return pilotProcessingCents(rows)
}

const identifier = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/)
const whole = z.number().int().safe()
const expense = whole.nonnegative().max(Math.floor(Number.MAX_SAFE_INTEGER / 10))
const eventSchema = z.discriminatedUnion('type', [
  z.object({
    type:z.literal('check'), id:identifier, draftId:identifier, revision:whole.positive(),
    submitted:whole, mailed:whole, eligibleReuse:z.boolean(), genuine:z.boolean(),
    costCents:expense.nullable(), standalone:z.boolean().default(false),
    outcome:z.enum(['completed', 'cancelled', 'failed', 'uncertain']),
  }).strict(),
  z.object({ type:z.literal('resolve'), id:identifier, checkId:identifier, costCents:expense }).strict(),
])

export type PilotValidationEvent = z.input<typeof eventSchema>
export type PilotValidationResult = {
  id:string
  status:'fresh' | 'reused' | 'blocked' | 'resolved' | 'replay'
  reason:string
  manualReview:boolean
  contributionMills:number | null
  costCents:number | null
  feeCents:0
  creditCents:0
}
export type PilotValidationSummary = {
  batches:number
  spentCents:number
  remainingCents:number
  unresolved:boolean
  results:PilotValidationResult[]
}

function contribution(mailed:number, costCents:number) {
  const mailing = mailed ? estimatePostcard('postcard_4x6', mailed, 'first_class').total.contributionMills : 0
  return mailing - costCents * 10
}

/**
 * Replay the entire ordered, server-owned fictional history across all drafts.
 * Reuse eligibility and genuine row counts are fixture facts, never customer attestations.
 * spentCents includes reservations. A cancelled or failed run never restores a slot.
 */
export function simulatePilotValidation(events:readonly PilotValidationEvent[]):PilotValidationSummary {
  const { maxBatches, budgetCents, feeCents, creditCents } = pilotValidationPolicy
  const drafts = new Set<string>()
  const seen = new Map<string, { input:string; result:PilotValidationResult }>()
  let spentCents = 0
  let pending:{ id:string; reserved:number } | undefined

  function apply(event:z.output<typeof eventSchema>):PilotValidationResult {
    const { id, costCents } = event
    const base = { id, feeCents, creditCents }
    const block = (reason:string):PilotValidationResult => ({
      ...base, status:'blocked', reason, manualReview:true, contributionMills:null, costCents:null,
    })
    if (event.type === 'resolve') {
      if (!pending || pending.id !== event.checkId) return block('Match the unresolved check before reconciliation.')
      // Report overruns even if they exceed the cap. Never release the conservative reservation.
      const extra = Math.max(0, event.costCents - pending.reserved)
      spentCents += extra
      pending = undefined
      return {
        ...base, status:'resolved', costCents:extra, contributionMills:null, manualReview:true,
        reason:spentCents > budgetCents ? 'Cost exceeded the budget. Keep new checks on hold.' :
          'Cost reconciled. The original batch and reservation still count.',
      }
    }

    const { submitted, mailed, outcome } = event
    if (event.standalone) return block('Validation is included only with the 4 x 6 mailing.')
    if (!event.genuine || submitted < 1 || mailed < 0 || mailed > submitted || (outcome !== 'completed' && mailed !== 0)) {
      return block('Use genuine recipients and a matching mailed count.')
    }
    if (event.eligibleReuse) {
      if (outcome !== 'completed') return block('Eligible reuse must not create another provider job.')
      return {
        ...base, status:'reused', costCents:0, contributionMills:contribution(mailed, 0), manualReview:false,
        reason:'Reused eligible results at zero cost.',
      }
    }
    const estimate = estimateValidationCents(submitted)
    if (estimate === null) return block('A fresh check requires 2 to 1,000 genuine addresses.')
    if (costCents !== estimate) return block('Confirm the header-inclusive estimate before a new check.')
    // A revision is not a new draft. Keep one slot per stable draft identity across the entire run.
    const draft = event.draftId.toLowerCase()
    if (drafts.has(draft)) return block('This draft already used its one new batch.')
    if (pending) return block('Reconcile the unresolved cost before a new batch.')
    if (drafts.size >= maxBatches) return block('All five batches have been used.')
    if (spentCents + estimate > budgetCents) return block('The new batch would exceed the $20 budget.')

    drafts.add(draft)
    spentCents += estimate
    if (outcome === 'uncertain') pending = { id, reserved:estimate }
    const contributionMills = pending ? null : contribution(mailed, estimate)
    const manualReview = contributionMills === null || contributionMills < 0
    return {
      ...base, status:'fresh', costCents:estimate, contributionMills, manualReview,
      reason:pending ? 'Cost unresolved. Hold new batches until reconciliation.' :
        manualReview ? 'Estimated loss. Hold the mailing for manual review.' : 'Simulated one included batch.',
    }
  }

  // Strict parsing fixes field order and rejects corrupt records instead of omitting a prior expense.
  const results = z.array(eventSchema).parse(events).map((event):PilotValidationResult => {
    const input = JSON.stringify(event)
    const previous = seen.get(event.id)
    if (previous) {
      const same = input === previous.input
      return {
        id:event.id, feeCents, creditCents, status:same ? 'replay' : 'blocked',
        costCents:same ? 0 : null, contributionMills:null, manualReview:!same || previous.result.manualReview,
        reason:same ? 'Already recorded. No new batch or cost.' : 'This event ID belongs to another request.',
      }
    }
    const result = apply(event)
    seen.set(event.id, { input, result })
    return result
  })
  return {
    batches:drafts.size, spentCents, remainingCents:Math.max(0, budgetCents - spentCents),
    unresolved:Boolean(pending), results,
  }
}
