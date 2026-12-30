import { strict as assert } from 'node:assert'
import { createHash, randomUUID } from 'node:crypto'
import { lateChanges, legacyResume, type LateChanges } from './checkout-changes.fixture'
import { mock } from 'node:test'
import { NextRequest } from 'next/server'
import { decodePDFRawStream, PDFArray, PDFDocument, PDFRawStream } from 'pdf-lib'

type Row = Record<string, unknown>
type Post = (path: string, body: Row, status: number) => Promise<Row>
export type ReviewFault = LateChanges & {
  interrupted: ReturnType<typeof import('./checkout-interruption').checkoutInterruption>
  beforeApproval?: () => void
  signedIn: string
}
type Fixture = {
  post: Post
  input: { orderState: Row }
  owner: string
  draft: string
  tables: Record<string, Row[]>
  files: Map<string, Buffer>
  fileInfo: Map<string, Row>
  quote: Row
  reviewFault: ReviewFault
  calls: string[]
}

// Run only in the isolated child, after its auth, DB, storage and payment doubles are installed.
export async function checkCheckoutReview(fixture: Fixture) {
  const { post, input, owner, draft, tables, files, fileInfo, quote, reviewFault, calls } = fixture
  const state = input.orderState
  const saved = tables.order_drafts[0]
  const reviews = tables.checkout_reviews
  const samples: string[] = []
  const extensive = process.argv.includes('approve')
  const approvalPath = 'orders/proof/approve'
  const create = (status: number) => post('payments/intent', input, status)
  const other = randomUUID()
  const old = new Date(0).toISOString()
  const alternateHash = '0'.repeat(64)
  const confirmations = { designLocked: true, termsAccepted: true, quoteRevision: quote.quoteRevision }
  // Model the server's JSON copy. Changes to the request must never mutate the saved draft.
  saved.order_state = JSON.parse(JSON.stringify(state))
  if (extensive) {
    // Exercise the real proof, approval and payment checks with only the
    // request containing the wizard's duplicate fields.
    const { nested, resumed } = await legacyResume(saved)
    saved.order_state = nested
    Object.assign(state, resumed)
    await post('orders/proof', { orderState: { ...resumed, campaignOptions: { isRepeating: true } } }, 409)
  }
  const changedDraft = { ...saved.order_state as Row, design: { designId: other } }

  async function issue() {
    const review = await post('orders/proof', input, 200)
    const previewId = review.proofId
    const pricing = review.pricing as Row
    assert.deepEqual(pricing, quote)
    assert.equal(typeof previewId, 'string')
    const path = owner + '/proofs/' + previewId + '.pdf'
    samples.push(path)
    const proof = files.get(path)
    assert.ok(proof)
    const { GET } = await import('../../app/api/orders/proof/route')
    const response = await GET(new NextRequest('http://localhost' + review.proofUrl), {})
    assert.equal(response.status, 200)
    const bytes = Buffer.from(await response.arrayBuffer())
    assert.deepEqual(bytes, proof)
    const pdfHash = createHash('sha256').update(bytes).digest('hex')
    const pages = (await PDFDocument.load(bytes)).getPageIndices().map(i => i + 1)
    assert.deepEqual(pages, [1, 2])
    assert.equal(reviews.length, 1)
    const row = reviews[0]
    assert.equal(row.owner_id, owner)
    assert.equal(row.draft_id, draft)
    assert.equal(row.draft_revision, saved.updated_at)
    assert.equal(row.preview_id, previewId)
    assert.equal(row.pdf_hash, pdfHash)
    assert.equal(row.page_count, 2)
    assert.equal(row.quote_revision, quote.quoteRevision)
    assert.equal(row.amount_cents, Math.round(Number(quote.totalPrice) * 100))
    assert.equal(row.approval_id, null)
    assert.equal(row.approved_at, null)
    const lifetime = Date.parse(String(row.expires_at)) - Date.parse(String(row.issued_at))
    assert.equal(lifetime, 30 * 60_000)
    const request = { ...confirmations, orderId: draft, previewId, pdfHash, pages, totalPrice: quote.totalPrice }
    return { proof, path, request, pricing: { ...pricing, previewId } }
  }

  const submitApproval = async (body: Row) => {
    const result = await post(approvalPath, body, 200)
    assert.ok(result.approvalId && result.approvedAt)
    assert.equal(result.approvalId, reviews[0].approval_id)
    assert.equal(result.approvedAt, reviews[0].approved_at)
    return { ...confirmations, previewId: body.previewId, approvalId: result.approvalId,
      approvedAt: result.approvedAt, approvedBy: owner }
  }

  const change = async (row: Row, key: string, value: unknown, check: () => Promise<unknown>) => {
    const had = Object.hasOwn(row, key)
    const previous = row[key]
    row[key] = value
    try { await check() } finally {
      if (had) row[key] = previous
      else delete row[key]
    }
  }
  const atExpiry = async (check: () => Promise<unknown>) => {
    const expiry = Date.parse(String(reviews[0].expires_at))
    assert.ok(expiry < Date.parse(String(saved.expires_at)))
    const clock = mock.method(Date, 'now', () => expiry)
    try { await check() } finally { clock.mock.restore() }
  }
  async function withheld(preview: unknown) {
    const { GET } = await import('../../app/api/orders/proof/route')
    const result = await GET(new NextRequest('http://localhost/api/orders/proof?id=' + preview), {})
    assert.equal(result.status, 404, 'A stale checkout sample must be withheld')
    assert.equal(result.headers.get('cache-control'), 'private, no-store')
    assert.doesNotMatch(await result.text(), /%PDF|company|sender|proofs\//i)
  }
  let superseded: Row | undefined
  if (extensive) {
    // An editor preview for a mailing must render the saved sender, even
    // though the artwork itself may still be changing in the editor.
    const designer = await import('../../app/api/design/preview/route')
    const link = { draftId: draft, revision: saved.updated_at, senderId: tables.contact_cards[0].id }
    const proposal = { designState: (state.design as Row).designJson, draft: link }
    const preview = (body: Row, code: number) => post('design/preview', body, code)
    await preview({ ...proposal, draft: { ...link, revision: old } }, 409)
    await preview({ ...proposal, draft: { ...link, senderId: other } }, 409)
    await preview({ ...proposal, sender: { company: 'Override' } }, 400)
    await change(reviewFault, 'signedIn', other, () => preview(proposal, 409))
    assert.equal(files.size, 0)
    const sample = await preview(proposal, 200)
    const file = owner + '/' + sample.previewId + '.pdf'
    samples.push(file)
    const get = async (code: number) => {
      const response = await designer.GET(new NextRequest('http://localhost' + sample.pdfUrl), {})
      assert.equal(response.status, code)
      if (code !== 200) assert.doesNotMatch(await response.text(), /%PDF|Robin|Juniper/)
    }
    await get(200)
    const bytes = files.get(file)!
    const doc = await PDFDocument.load(bytes)
    const contents = doc.getPage(1).node.Contents()
    assert.ok(contents instanceof PDFArray)
    // Artwork and addresses can have interleaved PDF draw instructions.
    // Read the actual text at the upper-left return-address coordinates.
    const printed = Array.from({ length: contents.size() }, (_, i) => {
      const data = decodePDFRawStream(contents.lookup(i, PDFRawStream)).decode()
      const operators = Buffer.from(data).toString('latin1')
      return Array.from(operators.matchAll(/([0-9.]+) ([0-9.]+) Tm\s*<([0-9A-Fa-f]+)>\s*Tj/g),
        match => ({ x: Number(match[1]), y: Number(match[2]), line: Buffer.from(match[3], 'hex').toString('latin1') }))
    }).flat().filter(item => Math.abs(item.x - 56.88) < 0.01 && item.y <= 306 && item.y >= 237.6)
      .sort((a, b) => b.y - a.y)
    assert.deepEqual(printed.map(item => item.line),
      ['Robin Example', 'Juniper Garden Club', '100 EXAMPLE WAY', 'BOSTON, MA 02108'])
    for (let i = 1; i < printed.length; ++i) assert.ok(Math.abs(printed[i - 1].y - printed[i].y - 13.68) < 0.01)
    await change(saved, 'updated_at', old, () => get(404))
    await change(tables.contact_cards[0], 'company', 'Another brand', async () => {
      await get(404)
      await preview(proposal, 409)
    })
    files.set(file, Buffer.concat([bytes, Buffer.from('extra')]))
    await get(404)
    files.set(file, bytes)
    assert.equal(files.size, 1)
    assert.equal(reviews.length, 0)

    // Exercise the actual registration boundary after the final price check.
    const { ProofArtwork } = await import('@/lib/assets/proof-artwork')
    const { ArtworkReview } = await import('@/lib/assets/artwork-bytes')
    let uploaded = false
    reviewFault.afterUpload = () => { uploaded = true }
    const verify = mock.method(ProofArtwork.prototype, 'verify', async () => {
      if (uploaded) throw new ArtworkReview()
    })
    try {
      await post('orders/proof', input, 400)
      assert.ok(uploaded)
      assert.equal(reviews.length, 0)
      assert.equal(files.size, 2)
      samples.push([...files.keys()].find(path => path !== file)!)
    } finally {
      verify.mock.restore()
      delete reviewFault.afterUpload
    }
    const prior = await issue()
    await reviewFault.interrupted.send('preview', prior.request, true)
    await reviewFault.interrupted.send('preview', prior.request)
    assert.equal(reviews[0].approval_id, null)
    assert.equal(reviews[0].approved_at, null)
    await post(approvalPath, { ...prior.request, orderId: 'malformed' }, 400)
    await post(approvalPath, { ...prior.request, designLocked: false }, 400)
    await post(approvalPath, { ...prior.request, termsAccepted: false }, 400)
    const denied = () => post(approvalPath, prior.request, 409)
    for (const delta of [{ previewId: other }, { orderId: other }, { pdfHash: alternateHash },
      { totalPrice: Number(quote.totalPrice) + 0.01 }, { quoteRevision: alternateHash }, { pages: [1] },
      { pages: [1, 1] }, { pages: [2, 1] }]) {
      await post(approvalPath, { ...prior.request, ...delta }, 409)
    }
    await change(reviewFault, 'signedIn', other, denied)
    const initialProof = fileInfo.get(prior.path)!
    await change(initialProof, 'metadata', { ...initialProof.metadata as Row, ylsPublication: alternateHash }, denied)
    await change(saved, 'user_id', other, denied)
    await change(saved, 'updated_at', old, denied)
    await change(saved, 'order_state', changedDraft, denied)
    // Equivalent resume inputs must not permit approval after a rewrite of
    // the underlying draft, even if the database revision stayed the same.
    await change(saved, 'order_state', { ...saved.order_state as Row, design: state.design }, denied)
    await atExpiry(denied)
    await change(tables.pricing_config[0], 'unit_amount', Number(tables.pricing_config[0].unit_amount) + 1, denied)
    assert.equal(reviews[0].approval_id, null)

    // A newer preview takes the slot after validation but before the old decision is written.
    reviewFault.beforeApproval = () => { reviews[0].preview_id = other }
    await denied()
    delete reviewFault.beforeApproval
    assert.equal(reviews[0].preview_id, other)
    assert.equal(reviews[0].approval_id, null)
    reviews[0].preview_id = prior.request.previewId
    const sender = tables.contact_cards[0]
    let restore: (() => void) | undefined
    reviewFault.beforeApproval = () => {
      restore = lateChanges(tables, calls, reviewFault).changeSender()
    }
    try {
      await denied()
      assert.ok(restore, 'The sender changed during approval')
      assert.equal(calls.length, 0)
      await withheld(prior.request.previewId)
    } finally {
      delete reviewFault.beforeApproval
      restore?.()
    }
    // A late edit might already have left an internal receipt. Request a new
    // proof and require a new review before doing anything with the order.
    const replacement = await issue()
    await withheld(prior.request.previewId)
    const unavailable = () => withheld(replacement.request.previewId)
    for (const [row, key, value] of [
      [sender, 'company', 'Updated name'], [sender, 'is_soft_deleted', true], [sender, 'user_id', other],
      [saved, 'updated_at', old], [saved, 'order_state', changedDraft], [saved, 'status', 'submitted'],
      [reviews[0], 'owner_id', other], [reviews[0], 'pdf_hash', alternateHash],
    ] as const) await change(row, key, value, unavailable)
    await atExpiry(unavailable)
    reviewFault.afterDownload = () => { restore = lateChanges(tables, calls, reviewFault).changeSender() }
    try { await unavailable() } finally { delete reviewFault.afterDownload; restore?.() }
    superseded = await submitApproval(replacement.request)
    state.pricing = replacement.pricing
    state.approval = superseded
  }

  if (process.argv.includes('upload')) {
    const timing = lateChanges(tables, calls, reviewFault)
    await timing.refuse(code => post('orders/proof', input, code), 'afterUpload', 1)
    assert.equal(reviews.length, 0)
    assert.equal(files.size, 1)
    samples.push([...files.keys()][0])
  }
  const current = await issue()
  const { request, proof, path } = current
  if (superseded) {
    assert.notEqual(superseded.previewId, request.previewId)
    await create(409)
    await post(approvalPath, { ...request, previewId: superseded.previewId }, 409)
  }
  state.pricing = current.pricing
  state.approval = { ...confirmations, previewId: request.previewId }
  await create(409)
  const modified = Buffer.concat([proof, Buffer.from('\n% changed bytes')])
  files.set(path, modified)
  await withheld(request.previewId)
  await post(approvalPath, request, 409)
  assert.equal(reviews[0].approval_id, null)
  files.set(path, proof)
  if (process.argv.includes('upload')) {
    const timing = lateChanges(tables, calls, reviewFault)
    await timing.sample(code => post(approvalPath, request, code), 1)
    assert.equal(reviews[0].approval_id, null)
  }
  // Lose the first response. Repeating the decision must recover one immutable receipt.
  await post(approvalPath, request, 200)
  const accepted = structuredClone(reviews[0])
  // A JSONB round trip can reorder keys without changing the saved content.
  saved.order_state = Object.fromEntries(Object.entries(saved.order_state as Row).reverse())
  const approval = await submitApproval(request)
  assert.deepEqual(reviews[0], accepted)
  state.approval = approval
  assert.equal(tables.checkout_attempts.length, 0)
  assert.equal(calls.length, 0)

  // Reuse the exact same negative cases at intent creation, authorization and new order insertion.
  async function checkGate(route: (status: number) => Promise<unknown>) {
    if (!extensive) return
    const before = { calls: [...calls], attempts: structuredClone(tables.checkout_attempts) }
    const denied = () => route(409)
    const info = fileInfo.get(path)
    assert.ok(info)
    for (const [row, key, value] of [
      [state, 'orderId', other], [state, 'approval', undefined], [state, 'approval', superseded],
      [state, 'campaignOptions', { isRepeating: true }],
      [approval, 'approvalId', other], [approval, 'approvedBy', other], [approval, 'previewId', other],
      [approval, 'approvedAt', old], [approval, 'designLocked', false], [approval, 'termsAccepted', false],
      [current.pricing, 'totalPrice', Number(quote.totalPrice) + 0.01], [current.pricing, 'previewId', other],
      [current.pricing, 'previewExpiresAt', Date.parse(String(accepted.expires_at)) + 1],
      [current.pricing, 'previewExpiresAt', 1],
      [saved, 'user_id', other], [saved, 'updated_at', old], [saved, 'order_state', changedDraft],
      [saved, 'order_state', { ...saved.order_state as Row, memo: 'Different saved revision' }],
      [saved, 'expires_at', old], [saved, 'status', 'submitted'], [reviews[0], 'owner_id', other],
      [reviews[0], 'amount_cents', Number(accepted.amount_cents) + 1], [reviews[0], 'pdf_hash', alternateHash],
      [reviews[0], 'expires_at', old], [info, 'createdAt', old], [info, 'metadata', {}],
      [info, 'metadata', { ...info.metadata as Row, ylsPublication: alternateHash }],
      [tables.pricing_config[0], 'unit_amount', Number(tables.pricing_config[0].unit_amount) + 1],
    ] as const) await change(row, key, value, denied)
    await atExpiry(denied)
    files.set(path, modified)
    await denied()
    files.delete(path)
    await denied()
    files.set(path, proof)
    const removed = reviews.pop()!
    await denied()
    reviews.push(removed)
    assert.deepEqual(reviews[0], accepted)
    assert.deepEqual(calls, before.calls)
    assert.deepEqual(tables.checkout_attempts, before.attempts)
    assert.equal(tables.orders.length, 0)

    // Edit the draft after the initial checks pass, during the simulated provider lookup.
    reviewFault.duringPaymentRead = () => { saved.updated_at = old }
    try {
      await denied()
      assert.equal(saved.updated_at, old)
      assert.deepEqual(calls.slice(before.calls.length).filter(call => call !== 'read'), [])
      assert.equal(tables.orders.length, 0)
    } finally {
      delete reviewFault.duringPaymentRead
      saved.updated_at = accepted.draft_revision
    }
  }

  function discardSamples() {
    const metadata = tables.orders[0].metadata as Row
    assert.deepEqual(metadata.checkout_review, {
      approvedAt: accepted.approved_at, pdfHash: request.pdfHash, draftRevision: accepted.draft_revision,
      previewId: request.previewId, expiresAt: accepted.expires_at, amountCents: accepted.amount_cents,
    })
    assert.ok(!JSON.stringify(metadata).includes(String(approval.approvalId)))
    // Never mistake a checkout sample for the separately generated official proof.
    for (const name of samples) {
      assert.ok(files.delete(name))
      fileInfo.delete(name)
    }
    reviews[0].expires_at = old
  }
  return { proof, checkGate, discardSamples }
}
