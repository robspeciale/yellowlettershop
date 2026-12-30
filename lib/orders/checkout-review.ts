import 'server-only'
import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { previewLifetimeMs, previewPath } from './preview-retention'
import { needsPublication, needsRecipient } from '@/lib/assets/preview-marker'
import { previewMetadata } from './preview-metadata'
import { currentOrderSender } from './current-sender'
import { PROOF_BUCKET } from './proof-storage'
import { loadTrustedCheckout, type TrustedQuote } from './trusted-checkout'
import { loadPricingConfig } from './pricing-config'
import { activeDraft, digest, draftHash, type Draft } from './checkout-draft'

export { activeDraft }

type State = Record<string, unknown>
const id = z.string().uuid()
const hash = z.string().regex(/^[0-9a-f]{64}$/)
const time = z.string().datetime({ offset: true })
const rowSchema = z.object({
  owner_id: id, draft_id: id, preview_id: id, draft_revision: time, draft_hash: hash,
  pdf_hash: hash, page_count: z.number().int().positive(), quote_revision: hash,
  amount_cents: z.number().int().positive().safe(), issued_at: time, expires_at: time,
  approval_id: id.nullable(), approved_at: time.nullable(),
})
type Review = z.infer<typeof rowSchema>
export const approvalRequest = z.object({
  orderId: id, previewId: id, quoteRevision: hash, totalPrice: z.number().positive().finite(),
  pdfHash: hash, pages: z.array(z.number().int().positive()).min(1).max(1000),
  designLocked: z.literal(true), termsAccepted: z.literal(true),
}).strict()
type Confirmation = z.infer<typeof approvalRequest>
export const reviewAgain = 'Reopen the latest draft and review a fresh proof and price before payment.'

// The editor may show unsaved artwork. A linked mailing still gets its
// sender from the saved draft. Never persist address fields in file metadata.
export async function designSender(db: SupabaseClient, owner: string, draftId: string) {
  const draft = await activeDraft(db, owner, draftId)
  if (!draft) return null
  const sender = await currentOrderSender(db, owner, draft.order_state)
  if (!sender) return null
  const latest = await activeDraft(db, owner, draftId)
  if (!latest || latest.updated_at !== draft.updated_at || draftHash(latest) !== draftHash(draft)) return null
  const context = digest(JSON.stringify([owner, draft.id, draft.updated_at, draftHash(draft), sender]))
  return { sender, revision: draft.updated_at, binding: (bytes: Uint8Array) => digest(context + digest(bytes)) }
}

const wizardCopies = {
  designAndContent: ['design', 'contactCard'],
  campaignSettings: ['mailingOptions', 'campaignOptions'],
  dataAndMapping: ['listData', 'columnMapping'],
}
const inputObject = (value: unknown): value is State =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

// Resuming a draft can add a missing copy of a wizard field. Compare both
// shapes without choosing a winner on conflict or rewriting the hashed draft.
function checkoutInputs(state: State) {
  const inputs: State = { accuzipValidation: state.accuzipValidation, addressValidation: state.addressValidation }
  for (const [group, keys] of Object.entries(wizardCopies)) {
    const section = state[group]
    if (section !== undefined && !inputObject(section)) return null
    const copy = { ...section }
    for (const key of keys) {
      const nested = copy[key]
      const flat = state[key]
      if (nested !== undefined && !inputObject(nested)) return null
      if (flat === undefined) continue
      if (!inputObject(flat) || (nested !== undefined && !isDeepStrictEqual(nested, flat))) return null
      copy[key] = flat
    }
    if (section !== undefined || Object.keys(copy).length) inputs[group] = copy
  }
  return inputs
}

// Only draft inputs reach pricing and rendering. Payment navigation, local clocks
// and prior review fields cannot change the purchase or establish approval.
export function sameInputs(draft: Draft, state: State) {
  if (draft.id !== state.orderId) return false
  const saved = checkoutInputs(draft.order_state)
  return saved !== null && isDeepStrictEqual(saved, checkoutInputs(state))
}

// The PDF read or write can outlast an exclusion, list edit or price change.
// Reprice without requesting another sample or approving a different revision.
async function currentSelection(db: SupabaseClient, draft: Draft, quote: TrustedQuote, row: Review): Promise<Draft | null> {
  const latest = await loadTrustedCheckout(db, draft.user_id, draft.order_state, await loadPricingConfig(db), false)
  if (!latest.ok || latest.quoteRevision !== quote.quoteRevision || latest.amountCents !== quote.amountCents ||
      latest.jobId !== quote.jobId || latest.recordCount !== quote.recordCount) return null
  const currentDraft = await activeDraft(db, draft.user_id, draft.id)
  return currentDraft && currentDraft.updated_at === row.draft_revision &&
    draftHash(currentDraft) === row.draft_hash && current(row) ? currentDraft : null
}

export async function registerSample(db: SupabaseClient, draft: Draft, quote: TrustedQuote,
  previewId: string, bytes: Uint8Array, pageCount: number, issued: string, verifyArtwork: () => Promise<void>) {
  const row = rowSchema.parse({
    owner_id: draft.user_id, draft_id: draft.id, preview_id: previewId, draft_revision: draft.updated_at,
    draft_hash: draftHash(draft), pdf_hash: digest(bytes), page_count: pageCount,
    quote_revision: quote.quoteRevision, amount_cents: quote.amountCents,
    issued_at: issued, expires_at: new Date(Date.parse(issued) + previewLifetimeMs).toISOString(),
    approval_id: null, approved_at: null,
  })
  if (!await currentSelection(db, draft, quote, row)) return false
  await verifyArtwork()
  if (!current(row) || Date.parse(draft.expires_at) <= Date.now()) return false
  const { error } = await db.from('checkout_reviews').upsert(row, { onConflict: 'draft_id' })
  return !error && current(row)
}

function current(row: Review) {
  const now = Date.now(), start = Date.parse(row.issued_at), end = Date.parse(row.expires_at)
  return start <= now && now < end && end - start === previewLifetimeMs &&
    (row.approval_id === null ? row.approved_at === null :
      row.approved_at !== null && start <= Date.parse(row.approved_at) && Date.parse(row.approved_at) <= now)
}

async function loadRow(db: SupabaseClient, draft: Draft, previewId: string,
  quote: Pick<TrustedQuote, 'quoteRevision' | 'amountCents'>) {
  const { data, error } = await db.from('checkout_reviews').select('*')
    .eq('draft_id', draft.id).eq('owner_id', draft.user_id).eq('preview_id', previewId).maybeSingle()
  const parsed = rowSchema.safeParse(data)
  if (error || !parsed.success) return null
  const row = parsed.data
  return row.owner_id === draft.user_id && row.draft_id === draft.id && row.preview_id === previewId &&
    row.draft_revision === draft.updated_at && row.draft_hash === draftHash(draft) &&
    row.quote_revision === quote.quoteRevision && row.amount_cents === quote.amountCents &&
    Date.parse(draft.expires_at) > Date.now() && current(row) ? row : null
}

// A copied link is not a receipt. The storage read may have taken place
// while the customer was saving a new revision or changing the sender.
export async function currentCheckoutDownload(db: SupabaseClient, owner: string,
  previewId: string, bytes: Uint8Array) {
  const { data, error } = await db.from('checkout_reviews').select('*')
    .eq('owner_id', owner).eq('preview_id', previewId).maybeSingle()
  const parsed = rowSchema.safeParse(data)
  if (error || !parsed.success) return false
  const row = parsed.data
  if (row.owner_id !== owner || row.preview_id !== previewId || !current(row) ||
      row.pdf_hash !== digest(bytes)) return false
  const draft = await activeDraft(db, owner, row.draft_id)
  if (!draft || draft.updated_at !== row.draft_revision || draftHash(draft) !== row.draft_hash ||
      !await currentOrderSender(db, owner, draft.order_state)) return false
  const latest = await activeDraft(db, owner, row.draft_id)
  if (!latest) return false
  const found = await loadRow(db, latest, previewId,
    { quoteRevision: row.quote_revision, amountCents: row.amount_cents })
  return !!found && found.pdf_hash === row.pdf_hash && found.page_count === row.page_count &&
    found.draft_revision === row.draft_revision && found.draft_hash === row.draft_hash &&
    found.issued_at === row.issued_at && found.expires_at === row.expires_at && current(row)
}

async function checkFile(db: SupabaseClient, row: Review) {
  const path = row.owner_id + '/proofs/' + row.preview_id + '.pdf'
  if (!previewPath.test(path)) return false
  const bucket = db.storage.from(PROOF_BUCKET)
  const info = await bucket.info(path)
  const file = previewMetadata.safeParse(info.data)
  // A protected preview is a review aid only. The current checkout gate
  // does not qualify private originals for production or payment.
  if (info.error || !file.success || file.data.name !== path || file.data.metadata.ylsPublication ||
      file.data.metadata.ylsSample || file.data.metadata.ylsDraft) return false
  const created = Date.parse(file.data.createdAt)
  const valid = () => created <= Date.now() && Date.now() < created + previewLifetimeMs && current(row)
  if (!valid()) return false
  const { data, error } = await bucket.download(path)
  if (error || !data || data.type.split(';')[0] !== 'application/pdf') return false
  const bytes = new Uint8Array(await data.arrayBuffer())
  return !needsPublication(bytes) && !needsRecipient(bytes) && digest(bytes) === row.pdf_hash && valid()
}

export async function confirmSample(db: SupabaseClient, draft: Draft, quote: TrustedQuote, input: Confirmation, signal?: AbortSignal) {
  const row = await loadRow(db, draft, input.previewId, quote)
  if (!row || input.orderId !== draft.id || input.quoteRevision !== row.quote_revision ||
      input.totalPrice !== quote.total || input.pdfHash !== row.pdf_hash ||
      input.pages.length !== row.page_count || input.pages.some((n, i) => n !== i + 1) ||
      !await checkFile(db, row) || !await currentSelection(db, draft, quote, row)) return null
  if (signal?.aborted) return null
  if (!row.approval_id) {
    // Conditional transition. Competing confirmations can recover the same receipt,
    // but cannot approve a replacement sample or renew the time limit.
    const { approval_id, approved_at, ...binding } = row
    const write = await db.from('checkout_reviews')
      .update({ approval_id: randomUUID(), approved_at: new Date().toISOString() })
      .match(binding).is('approval_id', approval_id).is('approved_at', approved_at)
      .select('approval_id').maybeSingle()
    if (write.error) return null
  }
  // A conditional receipt write cannot lock the sender, rates or PDF. If
  // something moved, withhold the receipt. Payment rechecks independently.
  if (!await checkFile(db, row)) return null
  const fresh = await currentSelection(db, draft, quote, row)
  const approved = fresh && await loadRow(db, fresh, row.preview_id, quote)
  if (!approved?.approval_id || !approved.approved_at || approved.pdf_hash !== row.pdf_hash ||
      approved.page_count !== row.page_count || approved.issued_at !== row.issued_at ||
      approved.expires_at !== row.expires_at) return null
  return { approvalId: approved.approval_id, approvedAt: new Date(approved.approved_at).toISOString() }
}

const submitted = z.object({
  orderId: id,
  approval: z.object({ approvedBy: id, previewId: id, approvalId: id, approvedAt: time,
    designLocked: z.literal(true), termsAccepted: z.literal(true), quoteRevision: hash }),
  pricing: z.object({ previewId: id, previewExpiresAt: z.number().int().positive().optional() }).passthrough(),
})

export async function verifiedSample(db: SupabaseClient, owner: string, state: State, quote: TrustedQuote) {
  const request = submitted.safeParse(state)
  if (!request.success) return null
  const { orderId, pricing, approval } = request.data
  const { previewId, previewExpiresAt, ...displayed } = pricing
  if (owner !== approval.approvedBy || approval.previewId !== previewId ||
      approval.quoteRevision !== quote.quoteRevision || !isDeepStrictEqual(displayed, quote.pricing) ||
      (previewExpiresAt !== undefined && previewExpiresAt <= Date.now())) return null
  const draft = await activeDraft(db, owner, orderId)
  if (!draft || !sameInputs(draft, state)) return null
  const row = await loadRow(db, draft, previewId, quote)
  if (!row || row.approval_id !== approval.approvalId || !row.approved_at ||
      Date.parse(row.approved_at) !== Date.parse(approval.approvedAt) ||
      (previewExpiresAt !== undefined && previewExpiresAt > Date.parse(row.expires_at)) ||
      !await checkFile(db, row)) return null
  const fresh = await currentSelection(db, draft, quote, row)
  const last = fresh && await loadRow(db, fresh, previewId, quote)
  if (!isDeepStrictEqual(row, last)) return null
  return { approvedAt: row.approved_at, pdfHash: row.pdf_hash, draftRevision: row.draft_revision,
    previewId: row.preview_id, expiresAt: row.expires_at, amountCents: row.amount_cents }
}
