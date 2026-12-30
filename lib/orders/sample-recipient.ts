import 'server-only'
import { NextResponse } from 'next/server'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { mapRowToRecipientDTO, type RecipientDTO } from '@/components/designer/preview/recipient-dto'
import { readAllPages } from './accuzip-intake'
import { activeDraft, digest, draftHash } from './checkout-draft'
import { draftIdle } from './draft-access'
import { draftJSON } from './draft-json'
import { noCache } from './history-page'
import { previewRecipient } from './preview-recipients'
import { savedRecipients } from './saved-recipients'
import { currentExclusionIssue } from './validation-exclusions'
import { sampleRecordSource } from './validation-selection'
import { verifiedSampleRows } from './validation-review'
import { validationInput, wizardReceipt } from './wizard-validation'
import { type SampleChoice, type SampleQuery, type SampleReference, sampleResults, sampleLists } from './sample-reference'

type Db = ReturnType<typeof import('@/utils/supabase/service').createClient>
type Lookup = Exclude<SampleQuery, { kind: 'lists' }> | SampleReference
type Candidate = { recipient: SampleReference; details: RecipientDTO; senderRequired?: boolean }
type RequestScope = { db: Db; req: Request; owner: string }
const changed = () => NextResponse.json({ error: 'Check the current mailing and reopen the preview.' }, { status: 409, headers: noCache })
const notFound = () => NextResponse.json({ error: 'Mailing unavailable.' }, { status: 404, headers: noCache })
const parentFields = 'id,name,created_by,is_active,source_type,purchase_count,updated_at'
const parent = z.object({
  id: z.string().uuid(), created_by: z.string().uuid(), is_active: z.literal(true),
  source_type: z.enum(['upload', 'manual', 'imported']), purchase_count: z.literal(0),
  updated_at: z.string().datetime({ offset: true }), name: z.string(),
})

function ownLists(db: Db, owner: string, count = false) {
  return db.from('mailing_lists').select(parentFields, count ? { count: 'exact' } : {})
    .eq('created_by', owner).eq('is_active', true).is('metadata->orderUploadStage', null)
    .in('source_type', ['upload', 'manual', 'imported']).eq('purchase_count', 0)
}

async function currentList({ db, owner }: RequestScope, id: string) {
  const { data, error } = await ownLists(db, owner).eq('id', id).maybeSingle()
  if (error) throw error
  const list = parent.safeParse(data)
  return list.success && list.data.id === id && list.data.created_by === owner ? list.data : null
}

function searchText(query: Lookup) {
  return 'search' in query ? query.search.trim().toLowerCase() : ''
}

function matches(row: RecipientDTO, term: string) {
  return !term || [row.firstName, row.lastName, row.addressLine1, row.addressLine2, row.city, row.state, row.zipCode]
    .join(' ').toLowerCase().includes(term)
}

async function mailing(scope: RequestScope, query: Extract<Lookup, { kind: 'order' }>) {
  const { db, owner, req } = scope
  const { draftId, jobId, revision } = query
  const draft = await activeDraft(db, owner, draftId)
  if (!draft) return notFound()
  const state = draft.order_state
  if (draft.updated_at !== revision || (state.orderId !== undefined && state.orderId !== draftId) ||
      !await draftIdle(db, owner, draftId)) return changed()
  const selection = validationInput(state)
  if (!selection) return changed()
  const list = selection.listData.source === 'saved_list' ? selection.listData.mailingListId : null
  const parent = list && await currentList(scope, list)
  if (list && !parent) return changed()
  const rows = await verifiedSampleRows(req, owner, jobId, db, state)
  if (rows instanceof NextResponse) return rows
  const version = draftHash(draft)
  const nested = state.designAndContent as { contactCard?: unknown } | undefined
  const senderRequired = !!(state.contactCard || nested?.contactCard)
  const source = { kind: 'order' as const, draftId, jobId, revision }
  const term = searchText(query)
  const matchesFound: Candidate[] = []
  for (const [index, row] of rows.entries()) {
    if ('index' in query && query.index !== index) continue
    const details = previewRecipient(row, index)
    if (!matches(details, term)) continue
    const fingerprint = digest(draftJSON([owner, source, version, index, row.id, details]))
    matchesFound.push({ details, senderRequired, recipient: { ...source, index, fingerprint } })
    if (matchesFound.length === 25) break
  }
  if (list && draftJSON(await currentList(scope, list)) !== draftJSON(parent)) return changed()
  if (!await draftIdle(db, owner, draftId)) return changed()
  const latest = await activeDraft(db, owner, draftId)
  if (!latest || latest.updated_at !== revision || draftHash(latest) !== version ||
      !wizardReceipt(latest.order_state) || req.signal.aborted) return changed()
  return matchesFound
}

const link = z.object({
  id: z.string().uuid(), status: z.literal('active'), mailing_list_id: z.string().uuid(),
  updated_at: z.string().datetime({ offset: true }),
  data_source: sampleRecordSource,
  mailing_lists: parent,
})

async function standalone(scope: RequestScope, query: Extract<Lookup, { kind: 'records' }>) {
  const { db, owner, req } = scope
  const listId = query.listId
  const list = await currentList(scope, listId)
  if (!list) return notFound()
  const read = (ids?: string[]) => readAllPages((from, to) => {
    let page = db.from('mailing_list_records')
      .select(`id,mailing_list_id,status,updated_at,address_line1,address_line2,city,state,zip_code,first_name,last_name,email,phone,additional_data,metadata,data_source,mailing_lists!inner(${parentFields})` as const, { count: 'exact' })
      .eq('mailing_list_id', listId).eq('status', 'active')
      .eq('mailing_lists.created_by', owner).eq('mailing_lists.is_active', true)
      .is('mailing_lists.metadata->orderUploadStage', null)
    if (ids) page = ids.length === 1 ? page.eq('id', ids[0]) : page.in('id', ids)
    return page.order('created_at', { ascending: false }).order('id', { ascending: false }).range(from, to)
  })
  const rows = await read('recordId' in query ? [query.recordId] : undefined)
  const snapshot = new Map(rows.map(row => [row.id, row]))
  for (const row of rows) {
    const parsed = link.safeParse(row)
    if (!parsed.success || parsed.data.mailing_list_id !== listId ||
        draftJSON(parsed.data.mailing_lists) !== draftJSON(list)) return changed()
  }
  // Reuse the exact column reconstruction used for the eventual mailing.
  // No private search text belongs in a browser or database URL.
  const saved = savedRecipients(rows)
  if (!saved) return changed()
  const term = searchText(query)
  const found: Candidate[] = []
  const selected: Record<string, unknown>[] = []
  for (const row of saved) {
    if ('recordId' in query && row.id !== query.recordId) return changed()
    const details = mapRowToRecipientDTO({ ...row, zip_code: row.zip })
    if (!matches(details, term)) continue
    const revision = snapshot.get(row.id)?.updated_at
    if (!revision) return changed()
    const fingerprint = digest(draftJSON([owner, list, revision, details]))
    selected.push(row)
    found.push({ details, recipient: { kind: 'records', listId, recordId: row.id, fingerprint } })
    if (found.length === 25) break
  }
  if (selected.length) {
    if (await currentExclusionIssue(db, owner, selected, selected)) return changed()
    // Edits advance the record revision even when the parent list does not
    // change. Recheck just the selected rows (at most 25) after exclusions.
    const ids = found.map(item => item.details.id)
    const latest = await read(ids)
    if (latest.length !== ids.length || latest.some(row =>
      !ids.includes(row.id) || !isDeepStrictEqual(snapshot.get(row.id), row))) return changed()
  }
  if (req.signal.aborted || draftJSON(await currentList(scope, listId)) !== draftJSON(list)) return changed()
  return found
}

function lookup(scope: RequestScope, query: Lookup) {
  return query.kind === 'order' ? mailing(scope, query) : standalone(scope, query)
}

export async function findSamples(scope: RequestScope, query: SampleQuery) {
  if (query.kind === 'lists') {
    const rows = await readAllPages((from, to) => ownLists(scope.db, scope.owner, true)
      .order('created_at', { ascending: false }).order('id', { ascending: false }).range(from, to))
    const lists = []
    for (const value of rows) {
      const list = parent.safeParse(value)
      if (list.success && list.data.created_by === scope.owner) {
        lists.push({ id: list.data.id, name: list.data.name.trim() || 'Untitled list' })
      }
    }
    return NextResponse.json(sampleLists.parse({ lists }), { headers: noCache })
  }
  const found = await lookup(scope, query)
  if (found instanceof NextResponse) return found
  const records: SampleChoice[] = found.map(({ recipient, details }) => {
    const { firstName, lastName, addressLine1, addressLine2, city, state, zipCode } = details
    return { recipient, firstName, lastName, addressLine1, addressLine2, city, state, zipCode }
  })
  return NextResponse.json(sampleResults.parse({ records }), { headers: noCache })
}

// Browser selection is only a reference. Resolve all printed values here.
export async function resolveSample(scope: RequestScope, recipient: SampleReference) {
  const found = await lookup(scope, recipient)
  return !(found instanceof NextResponse) && found.length === 1 &&
    draftJSON(found[0].recipient) === draftJSON(recipient) ? found[0] : null
}
