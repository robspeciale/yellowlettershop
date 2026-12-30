import { z } from 'zod'

export const reasons = {
  receipt_verified: 'Receipt and amount verified',
  variance_verified: 'Statement adjustment verified',
  check_amount: 'Amount needs confirmation',
  await_evidence: 'Awaiting supplier evidence',
  check_duplicate: 'Possible duplicate receipt',
  check_owner: 'Job or owner mismatch',
} as const
export const issues = {
  variance:'Cost dispute', exact:'Receipt match', missing:'Missing receipt', duplicate:'Duplicate receipt',
  scope:'Scope mismatch', incomplete:'Partial results', orphan:'Unmatched line',
} as const

export const holdReasons = {
  variance:'check_amount', exact:'await_evidence', missing:'await_evidence', duplicate:'check_duplicate',
  scope:'check_owner', incomplete:'await_evidence', orphan:'await_evidence',
} as const satisfies Record<keyof typeof issues,keyof typeof reasons>

const actor = z.string().regex(/^staff-(?:[0-9a-f]{16}|demo|sample)$/)
const id = z.string().regex(/^YLS-\d{4}$/)
const lineId = z.string().regex(/^SL-\d{3}$/)
const reference = z.string().regex(/^RC-\d{5}$/)
const cents = z.number().int().safe().nonnegative()
const version = z.number().int().positive().safe()
const literal = z.string().trim().min(1).max(160)
const action = z.enum(['match','accept','flag'])
const reason = z.enum(['receipt_verified','variance_verified','check_amount','await_evidence','check_duplicate','check_owner'])
export const commandSchema = z.object({
  caseId:id,version,action,lineId:lineId.nullable(),reason,
}).strict()
export type ReviewCommand = z.infer<typeof commandSchema>
export const auditSchema = z.object({
  actor,at:z.string().datetime(),command:commandSchema,
}).strict()
export type ReviewAudit = z.infer<typeof auditSchema>
const line = z.object({
  id:lineId,job:id,receipt:reference,owner:literal,rows:version,cents,detail:literal,
}).strict()
export type StatementLine = z.infer<typeof line>
const item = z.object({
  id,version,title:literal,owner:literal,rows:version.nullable(),expected:cents.nullable(),
  receipt:reference.nullable(),stage:literal,incident:literal,explanation:literal,
  issue:z.enum(['variance','exact','missing','duplicate','scope','incomplete','orphan']),
  status:z.enum(['open','held','resolved']),lineIds:z.array(lineId),audit:z.array(auditSchema),
  recorded:cents.nullable(),retained:cents.nullable(),occurredAt:z.string().datetime(),
}).strict()
export type ReviewItem = z.infer<typeof item>
export const queueSchema = z.object({
  actor,statement:literal,period:literal,rows:z.array(item),lines:z.array(line),
}).strict()
export type ReviewQueue = z.infer<typeof queueSchema>
export const money = (value:number|null) => value===null ? '—' : '$'+(value/100).toFixed(2)
