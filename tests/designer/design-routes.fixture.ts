import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { NextRequest } from 'next/server'
import { register } from 'tsconfig-paths'
import { privateSource } from '@/lib/assets/design-source'
import { element } from './image-samples'
import { PDFDocument } from 'pdf-lib'

const first = randomUUID(), other = randomUUID(), designId = randomUUID()
const created = '2026-12-10T01:00:00.000Z', edited = '2026-12-11T01:00:00.000Z', later = '2026-12-12T01:00:00.000Z'
const design = {
  formatId: 'postcard_4x6', orientation: 'landscape', templateId: 'blank', templateName: 'Fictional postcard',
  pages: { front: [], back: [] }, updatedAt: created,
}
type Route = (request: NextRequest, context: unknown) => Promise<Response>
type Row = Record<string, unknown> & { id: string; user_id: string; design_data: typeof design }
const images: { path: string; bytes: Buffer }[] = []
const tables = { saved_designs: new Map<string, Row>(), order_drafts: new Map<string, Row>() }
let actor = first, calls = 0, writes = 0, blocked = 0, loseReply = false
let conflict: 'checkout_attempts' | 'orders' | 'error' | undefined
let affected: string | undefined
let interruptEdit = false
const local = 'http://127.0.0.1:1'

function stub(name: string, exports: object) {
  const id = require.resolve(name)
  require.cache[id] = { id, filename: id, loaded: true, exports } as NodeModule
}

// Exercise Supabase JS serialization. Only the transport and fictional
// authentication are simulated. No instance, files or identity are shared.
async function storage(input: RequestInfo | URL, init?: RequestInit) {
  calls++
  const url = new URL(String(input))
  const name = url.pathname.slice('/rest/v1/'.length)
  if (url.origin === local && (name === 'orders' || name === 'checkout_attempts') && init?.method === 'GET') {
    const attempt = name === 'checkout_attempts'
    const params = url.searchParams
    if (params.get(attempt ? 'owner_id' : 'created_by') !== 'eq.' + actor ||
        (affected && params.get(attempt ? 'draft_id' : 'metadata->>checkout_draft_id') !== 'eq.' + affected)) {
      blocked++
      throw Error('Incorrect checkout query')
    }
    if (conflict === 'error') return Response.json({ message: 'Offline error' }, { status: 503 })
    return Response.json(name === conflict ? [{ id: randomUUID(), stripe_payment_intent_id: 'pi_fixture' }] : [])
  }
  if (url.origin !== local || (name !== 'saved_designs' && name !== 'order_drafts')) {
    blocked++
    throw Error('Outside fixture')
  }
  const table = tables[name]
  const payload = JSON.parse(String(init?.body ?? '{}'))
  const method = init?.method
  const headers = new Headers(init?.headers)
  const respond = (row?: Row) => Response.json(headers.get('Accept')?.includes('object') ? row ?? null : row ? [row] : [])
  const written = (row: Row) => {
    writes++
    table.set(row.id, row)
    if (interruptEdit) conflict = 'checkout_attempts'
    if (loseReply) {
      loseReply = false
      return Response.json({ message: 'Fictional loss after save' }, { status: 503 })
    }
    return respond(row)
  }
  if (method === 'POST') {
    const row = { id: randomUUID(), status: 'active', updated_at: created, ...payload }
    if (table.has(row.id)) return Response.json({ code: '23505' }, { status: 409 })
    return written(row)
  }
  const params = url.searchParams
  const row = table.get(params.get('id')?.slice(3) ?? '')
  if (!row || params.get('id') !== 'eq.' + row.id) return respond()
  // Missing filters should expose a failing assertion, never an accidental pass.
  if (params.has('user_id') && params.get('user_id') !== 'eq.' + row.user_id) return respond()
  if (method === 'GET') return respond(row)
  if (method !== 'PATCH') throw Error('Unexpected method')
  if (name === 'saved_designs') {
    const filter = params.get('design_data->>updatedAt')
    if (filter && filter !== 'eq.' + row.design_data.updatedAt) return respond()
  } else {
    if (params.get('status') !== 'eq.' + row.status || params.get('updated_at') !== 'eq.' + row.updated_at ||
        !params.get('expires_at')?.startsWith('gt.') || String(row.expires_at) <= params.get('expires_at')!.slice(3)) return respond()
  }
  return written({ ...row, ...payload })
}

async function exercise() {
  register({ baseUrl: process.cwd(), paths: {
    '@/*': ['./*'], 'server-only': ['node_modules/next/dist/compiled/server-only/empty.js'],
  } })
  globalThis.fetch = async () => { blocked++; throw Error('Offline rehearsal') }
  stub('@/lib/orders/proof-storage', { PROOF_BUCKET: 'offline-proofs' })
  const db = createClient(local, 'fictional-no-provider', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: storage },
  })
  stub('@/lib/auth/middleware', {
    withAuth: (handler: (req: NextRequest, context: { userId: string }) => Promise<Response>) =>
      (req: NextRequest) => handler(req, { userId: actor }),
  })
  stub('@/lib/orders/temporary-preview', { readTemporaryPreview: () => () => { throw Error('Unexpected preview read') } })
  stub('@/utils/supabase/service', { createClient: () => ({
    from: db.from.bind(db),
    storage: { from: () => ({ upload(path: string, bytes: Buffer) { images.push({ path, bytes }); return { error: null } } }) },
  }) })
  const save = await import('@/app/api/design/save/route') as { POST: Route; PUT: Route }
  const preview = await import('@/app/api/design/preview/route') as { POST: Route }
  const drafts = await import('@/app/api/orders/drafts/route') as { POST: Route }
  async function invoke(route: Route, input: object, expected = 200) {
    const response = await route(new NextRequest(local + '/offline', {
      method: route === save.PUT ? 'PUT' : 'POST', body: JSON.stringify(input),
    }), {})
    const body = await response.json()
    assert.equal(response.status, expected, 'Expected ' + expected + ', received ' + response.status + ' ' + (body.error ?? ''))
    assert.match(response.headers.get('cache-control') ?? '', /no-store/)
    if (expected >= 400) {
      assert.deepEqual(Object.keys(body), ['error'])
      assert.doesNotMatch(body.error, /23505|saved_designs|503|Fictional loss/)
    }
    return body
  }

  const create = { creationId: designId, designState: design }
  for (const invalid of [
    { formatId: '' }, { formatId: 'constructor' }, { formatId: 'unknown' }, { formatId: null },
    { orientation: null }, { orientation: 'flipped' }, { pages: { front: [] } },
    { pages: { front: [null], back: [] } }, { pages: { ...design.pages, middle: [] } }, { elements: [] },
  ]) {
    for (const route of [preview.POST, save.POST]) await invoke(route, { designState: { ...design, ...invalid } }, 400)
  }
  for (const request of [{ formatId: '' }, { formatId: 'letter_8_5x11' }, { orientation: 'portrait' }]) {
    for (const route of [preview.POST, save.POST]) await invoke(route, { designState: design, ...request }, 400)
  }
  for (const invalid of [{ templateId: 'other' }, { orderId: randomUUID() }, { designId }, { previousUpdate: created },
    { designState: { ...design, designId } }, { designState: { ...design, updatedAt: 'bad' } }]) {
    await invoke(save.POST, { ...create, ...invalid }, 400)
  }
  assert.equal(images.length, 0)
  assert.equal(calls, 0)

  for (const [input, width, height] of [
    [{ designState: design }, 7, 5],
    [{ designState: { elements: [], orientation: 'landscape', formatId: 'postcard_4x6' } }, 7, 5],
    [{ designState: { elements: [] }, orientation: 'landscape', formatId: 'postcard_4x6', addCropMarks: false }, 6.25, 4.25],
    [{ designState: { elements: [] } }, 8.75, 11.25],
    [{ designState: { ...design, formatId: 'postcard_6x9' } }, 9.25, 6.25],
    [{ designState: { ...design, formatId: 'postcard_6x11', orientation: 'portrait' } }, 6.25, 11.25],
  ] as const) {
    const body = await invoke(preview.POST, input)
    const image = images.at(-1)!
    assert.equal(image.path, first + '/' + body.previewId + '.pdf')
    assert.equal(body.pdfUrl, '/api/design/preview?id=' + body.previewId)
    assert.deepEqual([body.widthIn, body.heightIn, body.pageCount], [width, height, 2])
    const pdf = await PDFDocument.load(image.bytes)
    assert.equal(pdf.getPageCount(), 2)
    for (const page of pdf.getPages()) assert.deepEqual(page.getSize(), { width: width * 72, height: height * 72 })
  }

  loseReply = true
  await invoke(save.POST, create, 500)
  assert.equal(tables.saved_designs.size, 1)
  const recovered = await invoke(save.POST, { ...create, designState: { ...design, updatedAt: edited } })
  assert.equal(recovered.designId, designId)
  assert.equal(recovered.revision, created)
  await invoke(save.POST, { ...create, name: 'Somebody else' }, 409)
  await invoke(save.POST, { ...create, designState: { ...design, formatId: 'postcard_6x9' } }, 409)

  const edit = { designId, previousUpdate: created, designState: { ...design, designId, templateName: 'Revised', updatedAt: edited } }
  for (const bad of [{ creationId: randomUUID() }, { previousUpdate: undefined }, { previousUpdate: edited },
    { designState: { ...edit.designState, designId: randomUUID() } }]) {
    await invoke(save.PUT, { ...edit, ...bad }, 400)
  }
  actor = other
  await invoke(save.POST, create, 409)
  await invoke(save.PUT, edit, 409)
  assert.equal(writes, 1)
  actor = first
  loseReply = true
  await invoke(save.PUT, edit, 500)
  assert.equal((await invoke(save.PUT, edit)).revision, edited)
  await invoke(save.PUT, { ...edit, designState: { ...edit.designState, updatedAt: later, orientation: 'portrait' } }, 409)
  assert.equal(writes, 2)
  assert.equal(tables.saved_designs.get(designId)!.design_data.orientation, 'landscape')

  const link = {
    designId, designRevision: edited,
    orderState: { step: 1, payment: { paid: true }, pricing: { total: 5 }, approval: { termsAccepted: true } },
  }
  actor = other
  await invoke(drafts.POST, link, 404)
  actor = first
  await invoke(drafts.POST, { ...link, designRevision: undefined }, 409)
  await invoke(drafts.POST, { ...link, designRevision: created }, 409)
  assert.equal(tables.order_drafts.size, 0)
  const firstDraft = { ...link, creationId: randomUUID() }
  const draft = await invoke(drafts.POST, firstDraft)
  assert.equal(draft.orderId, firstDraft.creationId)
  assert.equal(draft.designId, designId)
  assert.equal(draft.designRevision, edited)
  await invoke(drafts.POST, firstDraft, 409)
  await invoke(drafts.POST, { ...firstDraft, orderId: draft.orderId }, 400)
  assert.equal(tables.order_drafts.size, 1)
  const stored = tables.order_drafts.get(draft.orderId)!.order_state as {
    design: object; designAndContent: { design: { designJson: unknown } }
  }
  assert.deepEqual(stored.designAndContent.design.designJson, edit.designState)
  assert.deepEqual(stored.design, stored.designAndContent.design)
  for (const key of ['payment', 'approval', 'pricing']) assert.ok(!(key in stored))
  const replace = { ...link, orderId: draft.orderId, expectedUpdate: draft.updatedAt }
  await invoke(drafts.POST, { ...replace, expectedUpdate: later }, 409)
  tables.order_drafts.get(draft.orderId)!.status = 'submitted'
  await invoke(drafts.POST, replace, 409)
  assert.equal(writes, 3)

  // The save route persists references only. It must neither fetch an
  // original nor silently swap one following a lost creation receipt.
  const id = randomUUID()
  const ref = privateSource({ id: randomUUID(), sha256: 'a'.repeat(64) })
  const next = privateSource({ id: randomUUID(), sha256: 'b'.repeat(64) })
  const pictured = {
    ...design, pages: { front: [element(ref.src, ref)], back: [] },
    backgrounds: { back: { image: { ...ref, fit: 'cover' } } },
  }
  const insert = { creationId: id, designState: pictured }
  loseReply = true
  await invoke(save.POST, insert, 500)
  await invoke(save.POST, { ...insert, designState: { ...pictured, backgrounds: {} } }, 409)
  assert.equal((await invoke(save.POST, insert)).designId, id)
  assert.equal(tables.saved_designs.get(id)!.id, id)
  assert.deepEqual(tables.saved_designs.get(id)!.design_data, pictured)
  const change = { designId: id, previousUpdate: created, designState: {
    ...pictured, designId: id, updatedAt: edited, backgrounds: { back: { image: { ...next, fit: 'contain' } } },
  } }
  loseReply = true
  await invoke(save.PUT, change, 500)
  assert.equal((await invoke(save.PUT, change)).revision, edited)
  assert.deepEqual(tables.saved_designs.get(id)!.design_data, change.designState)
  assert.equal(writes, 5)
  affected = randomUUID()
  const wizard = { creationId: affected, orderState: { step: 1, campaign: 'Fictional' } }
  await invoke(drafts.POST, { ...wizard, creationId: 'AAAAAAAA-1111-4222-8333-000000000000' }, 400)
  await invoke(drafts.POST, { ...wizard, expectedUpdate: created }, 400)
  await invoke(drafts.POST, { ...wizard, orderState: { step: 1, orderId: randomUUID() } }, 400)
  for (const marker of ['checkout_attempts', 'orders', 'error'] as const) {
    conflict = marker
    await invoke(drafts.POST, wizard, 409)
  }
  conflict = undefined
  loseReply = true
  await invoke(drafts.POST, wizard, 500)
  await invoke(drafts.POST, wizard, 409)
  actor = other
  await invoke(drafts.POST, wizard, 409)
  actor = first
  const row = tables.order_drafts.get(affected)!
  assert.equal(row.user_id, actor)
  assert.equal(writes, 6)
  const sameClock = new Date(Date.now() + 15_000).toISOString()
  row.updated_at = sameClock
  const editDraft = { orderId: affected, expectedUpdate: sameClock, orderState: { step: 1, campaign: 'Edit' } }
  for (const marker of ['checkout_attempts', 'orders', 'error'] as const) {
    conflict = marker
    await invoke(drafts.POST, editDraft, 409)
  }
  conflict = undefined
  actor = other
  await invoke(drafts.POST, editDraft, 409)
  actor = first
  assert.equal(writes, 6)
  const nextRevision = await invoke(drafts.POST, editDraft)
  assert.equal(Date.parse(nextRevision.updatedAt), Date.parse(sameClock) + 1)
  await invoke(drafts.POST, editDraft, 409)
  assert.equal(writes, 7)
  // Simulate a reservation becoming visible on the second read. Even a
  // successful storage response must not confirm an editable revision.
  interruptEdit = true
  await invoke(drafts.POST, { ...editDraft, expectedUpdate: nextRevision.updatedAt }, 409)
  assert.equal(writes, 8)
  assert.equal(tables.order_drafts.size, 2)
  assert.equal(blocked, 0)
  console.log('Verified saved designs, revisions and PDF dimensions')
}

exercise().catch(error => { console.error(error); process.exitCode = 1 })
