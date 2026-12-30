// Private local simulation only. No upload, persistence, PAF exchange or permission grant.
// The caller supplies a trusted review scope independently of the fictional list.
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { pilotValidationPolicy } from './pilot-validation'
import { timely } from './validation-statement'

const id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/)
const instant = z.number().int().positive().safe().max(8_640_000_000_000_000)
const scope = { tenant:id, order:id, revision:id }
const authorityShape = z.object({
  ...scope, canReview:z.boolean(), consent:z.boolean(), purpose:z.literal('postage'),
  now:instant, mailAt:instant,
}).strict()
const piece = z.object({
  kind:z.literal('piece'), recordId:id, version:id, decision:z.enum(['mail','exclude','duplicate']),
}).strict()
const row = z.discriminatedUnion('kind', [
  piece, z.object({kind:z.literal('header')}).strict(), z.object({kind:z.literal('padding')}).strict(),
])
// Project the CASS verdict to ZIP fields only. Preserve malformed numeric inputs
// for review without coercing them into strings or guessing lost leading zeros.
const part = z.union([z.string().max(32),z.number().finite(),z.boolean()]).nullish()
const result = z.object({
  ...scope, recordId:id, version:id, validatedAt:instant, validUntil:instant,
  valid:z.boolean(), standardized:z.object({zip:part,plus4:part}).strict().nullish(),
}).strict()
const limit = pilotValidationPolicy.maxFresh
const listShape = z.object({
  ...scope, source:z.literal('fictional'), approved:z.boolean(),
  rows:z.array(row), results:z.array(result),
}).strict()

export type PostageAuthority = z.infer<typeof authorityShape>
export type PostageList = z.infer<typeof listShape>
type Result = z.infer<typeof result>
type Piece = z.infer<typeof piece>

const denied = Object.freeze({status:'denied'} as const)
type Issue = 'empty'|'duplicate-piece'|'unmatched-result'|'missing-result'|'stale-result'|
  'conflicting-results'|'not-deliverable'|'missing-zip'|'malformed-zip'|'multiple-headers'

function classify(record:Result, source:Piece, authority:PostageAuthority): Issue | {zip9:string} {
  if (record.revision !== authority.revision || record.version !== source.version ||
      record.validUntil <= authority.mailAt || !timely(record.validatedAt,authority.now,authority.mailAt)) {
    return 'stale-result'
  }
  if (!record.valid) return 'not-deliverable'
  const {zip,plus4} = record.standardized ?? {}
  if (zip == null || plus4 == null || zip === '' || plus4 === '') return 'missing-zip'
  if (typeof zip !== 'string' || typeof plus4 !== 'string' || !/^\d{5}$/.test(zip) || !/^\d{4}$/.test(plus4)) {
    return 'malformed-zip'
  }
  return {zip9:zip + plus4}
}

// One fingerprint per selection and set of original verdicts. Exact redelivery
// is harmless. A corrected address must have an updated version or verdict.
function fingerprint(list:PostageList, mailAt:number, evidence:Set<string>) {
  return createHash('sha256').update(JSON.stringify([
    'yls-postage-v1',list.tenant,list.order,list.revision,mailAt,
    list.rows.map(r=>JSON.stringify(r)).sort(),[...evidence].sort(),
  ])).digest('hex')
}

export function groupPostage(authority:PostageAuthority, list:PostageList) {
  const access = authorityShape.safeParse(authority)
  if (process.env.NODE_ENV === 'production' || !access.success || !access.data.canReview || !access.data.consent) {
    return denied
  }
  const current = access.data
  const input = listShape.safeParse(list)
  if (!input.success || !input.data.approved || input.data.tenant !== current.tenant ||
      input.data.order !== current.order || input.data.revision !== current.revision) return denied
  const data = input.data
  const issues = new Set<Issue>()
  // Private references let staff reconcile the original selection without
  // copying address fields. A repeated reference produces one exception.
  const exceptions = new Map<string,Issue>()
  const flag = (ref:string, issue:Issue) => {
    issues.add(issue)
    exceptions.set(ref,issue)
  }
  const pieces = data.rows.filter((r):r is Piece=>r.kind === 'piece')
  if (pieces.length > limit) return denied
  const headers = data.rows.filter(r=>r.kind === 'header').length
  const padding = data.rows.length - pieces.length - headers
  if (headers > 1) issues.add('multiple-headers')

  const sources = new Set<string>()
  const repeated = new Set<string>()
  for (const source of pieces) {
    if (sources.has(source.recordId)) repeated.add(source.recordId)
    sources.add(source.recordId)
  }

  const evidence = new Set<string>()
  const replies = new Map<string, Result[]>()
  for (const answer of data.results) {
    if (answer.tenant !== current.tenant || answer.order !== current.order) return denied
    const key = JSON.stringify(answer)
    if (evidence.has(key)) continue
    evidence.add(key)
    if (!sources.has(answer.recordId)) {
      flag(answer.recordId,'unmatched-result')
      continue
    }
    const matches = replies.get(answer.recordId) ?? []
    matches.push(answer)
    replies.set(answer.recordId,matches)
  }

  const totals = new Map<string,number>()
  let excluded = 0, unresolved = 0, grouped = 0
  for (const source of pieces) {
    const {recordId,decision} = source
    // Ambiguous identity must not be resolved by input order or ZIP equality.
    if (repeated.has(recordId)) {
      flag(recordId,'duplicate-piece')
      unresolved++
      continue
    }
    if (decision !== 'mail') {
      excluded++
      continue
    }
    const answers = replies.get(recordId) ?? []
    if (answers.length !== 1) {
      flag(recordId,answers.length ? 'conflicting-results' : 'missing-result')
      unresolved++
      continue
    }
    const outcome = classify(answers[0],source,current)
    if (typeof outcome === 'string') {
      flag(recordId,outcome)
      unresolved++
      continue
    }
    totals.set(outcome.zip9,(totals.get(outcome.zip9) ?? 0) + 1)
    grouped++
  }
  if (pieces.length === excluded) issues.add('empty')
  const groups = [...totals.keys()].sort().map(zip9=>({zip9,pieces:totals.get(zip9)!}))
  const review = [...exceptions.keys()].sort().map(ref=>({ref,issue:exceptions.get(ref)!}))
  const status:'ready'|'hold' = issues.size ? 'hold' : 'ready'
  return {
    status,groups,review,source:pieces.length,grouped,unresolved,excluded,headers,padding,
    issues:[...issues].sort(),fingerprint:fingerprint(data,current.mailAt,evidence),
  }
}
