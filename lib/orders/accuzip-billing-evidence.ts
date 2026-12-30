import { z } from 'zod'

export const retrievalWindowMs = 45 * 86_400_000
const maxTime = 8_640_000_000_000_000
const timestamp = z.number().int().safe().nonnegative().max(maxTime)
const receipt = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/),
  atMs: timestamp,
  kind: z.enum(['preview', 'document', 'json', 'zip', 'list', 'quote', 'advanced-quote']),
  outcome: z.enum(['success', 'failed', 'partial', 'unknown']),
  rowsVerified: z.boolean().default(false),
}).strict()
const job = z.object({
  guid: z.string().uuid().toLowerCase(),
  createdAtMs: timestamp.max(maxTime - retrievalWindowMs),
  estimatedCents: z.number().int().safe().positive().nullable(),
  // Null means no reliable download history. [] means a known absence of downloads.
  receipts: z.array(receipt).nullable(),
}).strict()
export type BillingJob = z.input<typeof job>

function assessJob(input: z.output<typeof job>, asOfMs: number) {
  const deadlineMs = input.createdAtMs + retrievalWindowMs
  const seen = new Map<string, string>()
  let downloaded = false
  let rowsVerified = false
  let fullDownloads = 0
  let uncertain = input.receipts === null
  let preview = false
  let failedCalls = 0
  let advancedQuote = false
  let uncertainQuote = false
  let budgetFull = false
  for (const event of input.receipts ?? []) {
    const prior = seen.get(event.id)
    const signature = JSON.stringify(event)
    if (prior === signature) continue
    if (prior || event.atMs < input.createdAtMs || event.atMs > asOfMs) {
      throw Error('Conflicting download evidence.')
    }
    seen.set(event.id, signature)
    if (event.outcome === 'failed') {
      failedCalls++
      continue
    }
    if (event.kind === 'quote') continue
    if (event.kind === 'advanced-quote') {
      advancedQuote = true
      uncertainQuote ||= event.outcome !== 'success'
      continue
    }
    if (event.kind === 'preview') {
      preview = true
      continue
    }
    // Keep possible full-result exposure for an ambiguous transfer. Never infer a supplier debit.
    if (event.kind !== 'document') budgetFull = true
    if (event.outcome !== 'success' || event.atMs >= deadlineMs) {
      uncertain = true
      continue
    }
    if (event.kind === 'document') {
      downloaded = true
      continue
    }
    // A verified JSON result still needs written confirmation for the download ratio.
    rowsVerified ||= event.rowsVerified
    if (event.kind === 'json') {
      uncertain = true
      continue
    }
    downloaded = true
    fullDownloads++
  }
  // A repeat call may need a supplier adjustment. Never infer an extra fee or a free retry.
  const repeatDownloads = uncertain ? null : Math.max(0, fullDownloads - 1)
  const firstFullEstimateCents = !uncertain && fullDownloads ? input.estimatedCents : null
  const advancedQuoteReview = uncertainQuote || (advancedQuote && !downloaded)
  return {
    deadlineMs, retrievalHold: asOfMs >= deadlineMs, downloaded, rowsVerified,
    firstFullEstimateCents, repeatDownloads, failedCalls, advancedQuoteReview,
    qualificationUnknown: uncertain && !downloaded,
    budgetedFirstFullCents: budgetFull ? input.estimatedCents : null,
    review: uncertain || failedCalls > 0 || advancedQuoteReview || fullDownloads > 1 || (preview && !downloaded) ||
      (downloaded && (!rowsVerified || firstFullEstimateCents === null)),
  }
}

/**
 * Local rehearsal for one supplier account and reporting period. Count original jobs once.
 * Ratio and processing estimates describe evidence only. Neither is an invoice or a retry decision.
 */
export function simulateAccuzipBilling(jobs: readonly BillingJob[], asOfMs: number) {
  timestamp.parse(asOfMs)
  const distinct = new Map<string, z.output<typeof job>>()
  for (const input of z.array(job).parse(jobs)) {
    if (input.createdAtMs > asOfMs) throw Error('Job starts after the reporting cutoff.')
    const prior = distinct.get(input.guid)
    if (!prior) {
      distinct.set(input.guid, input)
      continue
    }
    if (prior.createdAtMs !== input.createdAtMs || prior.estimatedCents !== input.estimatedCents ||
        (prior.receipts === null) !== (input.receipts === null)) {
      throw Error('Conflicting original job evidence.')
    }
    prior.receipts?.push(...(input.receipts ?? []))
  }

  const results = Array.from(distinct.values(), input => assessJob(input, asOfMs))
  const downloaded = results.filter(r => r.downloaded).length
  const knownFirstFullCents = results.reduce((sum, r) => sum + (r.firstFullEstimateCents ?? 0), 0)
  const budgetedFirstFullCents = results.reduce((sum, r) => sum + (r.budgetedFirstFullCents ?? 0), 0)
  if (![knownFirstFullCents, budgetedFirstFullCents].every(Number.isSafeInteger)) throw Error('Unsafe total estimate.')
  const unresolved = results.filter(r => r.qualificationUnknown).length
  const ratio = !results.length ? 'no_jobs' : unresolved ? 'unresolved' : downloaded * 2 === results.length ? 'half'
    : downloaded * 2 > results.length ? 'above_half' : 'below_half'
  return {
    jobs: results.length, downloaded, unresolved, ratio, knownFirstFullCents, budgetedFirstFullCents, results,
    review: ratio !== 'above_half' || results.some(r => r.review),
  }
}
