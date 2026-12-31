import { createHash } from 'node:crypto'
import { z } from 'zod'
import { CheckoutError } from './checkout-errors'
import { CheckoutMailingOptionsSchema, stateObject } from './checkout-input'

const text = z.string().trim().max(1024).refine(value => !value.includes('\0'))
export const CheckoutRecipientSchema = z.object({
  first_name: text,
  last_name: text,
  address_line_1: text.refine(value => value.length > 0),
  address_line_2: text,
  city: text.refine(value => value.length > 0),
  state: text.refine(value => value.length > 0),
  zip_code: text.refine(value => value.length > 0),
  company: text,
  email: text,
  phone: text,
})

const DigestSchema = z.string().regex(/^[0-9a-f]{64}$/)
const SnapshotContentSchema = z.object({
  version: z.literal(1),
  userId: z.string().uuid(),
  validationJobId: z.string().uuid(),
  sourceKind: z.enum(['saved_list', 'inline']),
  sourceListId: z.string().uuid().nullable(),
  sourceDigest: DigestSchema,
  recordCount: z.number().int().min(1).max(100_000),
  amountCents: z.number().int().min(1).max(99_999_999),
  currency: z.literal('usd'),
  mailingOptions: CheckoutMailingOptionsSchema,
  recipients: z.array(CheckoutRecipientSchema).min(1).max(100_000),
})

const SnapshotSchema = SnapshotContentSchema.extend({ digest: DigestSchema })
export type CheckoutRecipient = z.infer<typeof CheckoutRecipientSchema>
export type CheckoutSnapshot = z.infer<typeof SnapshotSchema>
export type CheckoutSnapshotContent = z.infer<typeof SnapshotContentSchema>

function digestContent(content: CheckoutSnapshotContent): string {
  // Zod constructs a fixed field order; JSON key order from Postgres is irrelevant.
  return createHash('sha256').update(JSON.stringify(SnapshotContentSchema.parse(content))).digest('hex')
}

export function createCheckoutSnapshot(content: CheckoutSnapshotContent): CheckoutSnapshot {
  const parsed = SnapshotContentSchema.parse(content)
  return { ...parsed, digest: digestContent(parsed) }
}

export interface CheckoutSnapshotOrder {
  checkout_version?: number | null
  created_by?: string | null
  record_count?: number | null
  total_cost?: number | null
  metadata?: { checkout?: unknown; order_state?: Record<string, unknown> } | null
}

/** A historic browser-supplied metadata.checkout must never qualify as a trusted snapshot. */
export function readCheckoutSnapshot(order: CheckoutSnapshotOrder): CheckoutSnapshot | null {
  if (order.checkout_version == null) return null
  const parsed = SnapshotSchema.safeParse(order.metadata?.checkout)
  if (order.checkout_version !== 1 || !parsed.success) {
    throw new CheckoutError(409, 'The order has no valid checkout snapshot.')
  }
  const snapshot = parsed.data
  if (snapshot.userId !== order.created_by || snapshot.recordCount !== order.record_count ||
      snapshot.recipients.length !== snapshot.recordCount ||
      (snapshot.sourceKind === 'saved_list') !== (snapshot.sourceListId !== null) ||
      snapshot.digest !== digestContent(snapshot) ||
      order.total_cost !== snapshot.amountCents / 100) {
    throw new CheckoutError(409, 'The order does not match its verified checkout snapshot.')
  }
  return snapshot
}

export function checkoutProofState(order: CheckoutSnapshotOrder): Record<string, unknown> {
  const state = order.metadata?.order_state ?? {}
  const snapshot = readCheckoutSnapshot(order)
  if (!snapshot) return state
  const listData = { manualRecords: [snapshot.recipients[0]], totalRecords: snapshot.recordCount }
  return {
    ...state,
    listData,
    dataAndMapping: { ...stateObject(state.dataAndMapping), listData },
    mailingOptions: snapshot.mailingOptions,
  }
}
