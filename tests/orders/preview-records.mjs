// Read-only PostgREST double for fictional checkout downloads. Never forward
// a REST query to the local database, including one this fixture cannot answer.
import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'

const columns = {
  checkout_reviews: 'owner_id,draft_id,preview_id,draft_revision,draft_hash,pdf_hash,page_count,quote_revision,amount_cents,issued_at,expires_at,approval_id,approved_at',
  order_drafts: 'id,user_id,status,updated_at,expires_at,order_state',
  contact_cards: 'id,user_id,is_soft_deleted,first_name,last_name,company,email,phone,street_address,suite_unit_apt,city,state,zip_code',
}
const filters = {
  checkout_reviews: ['owner_id', 'preview_id'],
  order_drafts: ['id', 'user_id', 'status'],
  contact_cards: ['id', 'user_id', 'is_soft_deleted'],
}
const uuid = /^eq\.[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i
const project = (table, row) => Object.fromEntries(columns[table].split(',').map(name => [name, row[name]]))

// The child needs only these rows. Never pass accounts, cookies, auth clients,
// catalog entries or the enclosing test context through IPC.
export function previewSnapshot(tables) {
  const rows = Object.fromEntries(Object.keys(columns).map(table =>
    [table, tables[table].map(row => project(table, row))]))
  return JSON.parse(JSON.stringify(rows, (key, value) => {
    if (/password|secret|token|api[_-]?key|cookie|credential|authorization|^key$|^session$/i.test(key)) {
      throw Error('Unexpected field in fictional preview data')
    }
    return value
  }))
}

export function previewReads(origin, source, localService) {
  return async (input, init) => {
    const url = new URL(input.url ?? input)
    if (url.origin !== origin || url.username || url.password) throw Error('Nonlocal read blocked')
    if (localService && /^\/(auth|storage)\/v1\//.test(url.pathname)) {
      return localService(input, { ...init, redirect: 'error' })
    }
    const table = /^\/rest\/v1\/(checkout_reviews|order_drafts|contact_cards)$/.exec(url.pathname)?.[1]
    const params = url.searchParams
    if (!table || (init?.method ?? input.method ?? 'GET') !== 'GET' || init?.body || input.body ||
        params.get('select') !== (table === 'checkout_reviews' ? '*' : columns[table])) {
      throw Error('Unexpected preview query')
    }
    const names = table === 'checkout_reviews' && params.has('draft_id')
      ? [...filters[table], 'draft_id'] : filters[table]
    if ([...params].length !== names.length + 1 || names.some(name => {
      const value = params.get(name)
      if (name === 'status') return value !== 'eq.active'
      if (name === 'is_soft_deleted') return value !== 'eq.false'
      return !uuid.test(value)
    })) throw Error('Unexpected preview filter')
    const rows = source()[table].filter(row =>
      names.every(name => params.get(name) === 'eq.' + row[name]))
    return Response.json(rows.map(row => project(table, row)), { headers: { 'Cache-Control': 'private, no-store' } })
  }
}

export function senderRecord(selection, updatedAt) {
  const { id, userId, firstName, lastName, company, email, phone, address } = selection.contactCardData
  return {
    id, user_id: userId, name: firstName + ' ' + lastName, company: company ?? '',
    first_name: firstName, last_name: lastName, email, phone,
    street_address: address.address_line_1, suite_unit_apt: address.address_line_2 ?? null,
    city: address.city, state: address.state, zip_code: address.zip_code,
    is_default: true, is_soft_deleted: false, created_at: updatedAt, updated_at: updatedAt,
  }
}

export function previewDraft(account) {
  return {
    id: account.draft, user_id: account.owner, status: 'active', updated_at: account.updatedAt,
    expires_at: account.expiresAt, order_state: structuredClone(account.state),
  }
}

export function browserCards(account) {
  const card = account?.card
  return account?.owner && card?.user_id === account.owner && card.is_soft_deleted === false ? [card] : []
}

const hash = value => createHash('sha256').update(value).digest('hex')
const draftHash = draft => hash(JSON.stringify(draft.order_state, (_, value) =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]])) : value))

// Take a snapshot once at generation. A read must never rebind an existing
// document to a revised draft, replacement sender or later expiration.
export function previewReceipt(draft, previewId, bytes, issuedAt) {
  const revision = draftHash(draft)
  return {
    owner_id: draft.user_id, draft_id: draft.id, preview_id: previewId,
    draft_revision: draft.updated_at, draft_hash: revision, pdf_hash: hash(bytes), page_count: 2,
    quote_revision: hash('fictional-price-165-' + revision), amount_cents: 165,
    issued_at: issuedAt, expires_at: new Date(Date.parse(issuedAt) + 1800000).toISOString(),
    approval_id: null, approved_at: null,
  }
}

export function currentPreview(account, file) {
  const row = file?.review
  if (!row || account.last?.id !== file.id || file.expired || account.missing || !account.card || !account.state.contactCard ||
      row.draft_id !== account.draft || row.owner_id !== account.owner || row.preview_id !== file.id ||
      row.draft_revision !== account.updatedAt || row.pdf_hash !== file.hash ||
      !(Date.parse(row.issued_at) <= Date.now() && Date.now() < Date.parse(row.expires_at)) ||
      !(Date.now() < Date.parse(account.expiresAt))) return false
  return draftHash(previewDraft(account)) === row.draft_hash &&
    isDeepStrictEqual(project('contact_cards', account.card),
      project('contact_cards', senderRecord(account.state.contactCard, account.updatedAt)))
}

// The browser rehearsal uses static PDFs. Return no invented recipient
// or validation result, and only for the active synthetic mailing.
export function browserRecipients(account, expectedOwner, query) {
  const jobId = account?.state?.accuzipValidation?.orderId
  if (!jobId || !expectedOwner || account.owner !== expectedOwner || account.missing ||
      !(Date.now() < Date.parse(account.expiresAt)) || query?.kind !== 'order' ||
      query.draftId !== account.draft || query.revision !== account.updatedAt ||
      query.jobId !== jobId || typeof query.search !== 'string' || query.search.length > 200 ||
      Object.keys(query).length !== 5) return null
  return { records: [] }
}

export function browserRecords(accounts) {
  return {
    order_drafts: accounts.filter(account => !account.missing).map(previewDraft),
    contact_cards: accounts.map(account => account.card).filter(Boolean),
    checkout_reviews: accounts.map(({ last }) => {
      if (!last?.expired || !last.review) return last?.review
      // Let the built reader enforce the expired 30-minute lease.
      return { ...last.review, issued_at: '2020-01-01T00:00:00.000Z', expires_at: '2020-01-01T00:30:00.000Z' }
    }).filter(Boolean),
  }
}
