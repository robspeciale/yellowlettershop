import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { register } from 'tsconfig-paths'

// Keep the server-only loader and network guard inside a disposable process.
// Node imports the ESM fixture directly, including on older CommonJS test runners.
if (typeof describe === 'function') describe('Read-only fictional preview records', () => {
  it('checks the real checkout reader with Supabase, draft changes and interrupted reads', function () {
    this.timeout(30000)
    const output = execFileSync(process.execPath, ['-r', './tests/setup/register.js', '-e',
      "import('./tests/orders/preview-records.mjs').then(require('./tests/orders/preview-records.test.ts').exercise)",
    ], { encoding: 'utf8', timeout: 25000, windowsHide: true, stdio: 'pipe' })
    assert.match(output, /Verified fictional preview reads/)
  })
})

export async function exercise(fixture: typeof import('./preview-records.mjs')) {
  global.fetch = async () => { throw Error('Network disabled') }
  register({
    baseUrl: process.cwd(),
    paths: { '@/*': ['./*'], 'server-only': ['node_modules/next/dist/compiled/server-only/empty.js'] },
  })
  const { currentCheckoutDownload } = await import('@/lib/orders/checkout-review')
  const { readSenderCards } = await import('@/lib/orders/sender-selection')
  const { browserCards, browserRecords, previewDraft, senderRecord, previewReceipt, currentPreview, previewReads, previewSnapshot } = fixture
  const origin = 'https://fictional.invalid'
  const bytes = Buffer.from('%PDF-1.7 fictional checkout only')
  const hash = createHash('sha256').update(bytes).digest('hex')
  function account() {
    const owner = randomUUID(), id = randomUUID()
    const updatedAt = new Date(Date.now() - 5000).toISOString()
    const contactCard = { contactCardId: id, contactCardData: {
      id, userId: owner, firstName: 'Fictional', lastName: 'Sender', email: 'sample@example.invalid',
      phone: '202-555-0109', address: { address_line_1: '12 Test Road', city: 'Boston', state: 'MA', zip_code: '02108' },
    } }
    const data = {
      owner, draft: randomUUID(), updatedAt, expiresAt: new Date(Date.now() + 3600000).toISOString(),
      state: { contactCard, design: { designId: randomUUID() } }, card: senderRecord(contactCard, updatedAt),
      missing: false,
    }
    const preview = randomUUID()
    const review = previewReceipt(previewDraft(data), preview, bytes, updatedAt)
    return { ...data, last: { id: preview, hash, review, expired: false } }
  }

  const a = account(), b = account()
  const jobId = randomUUID()
  const standalone = { ...a, state: { ...a.state, accuzipValidation: { orderId: jobId } } }
  const query = { kind: 'order', draftId: a.draft, revision: a.updatedAt, jobId, search: '' }
  const { browserRecipients } = fixture
  assert.deepEqual(browserRecipients(standalone, a.owner, query), { records: [] })
  for (const viewer of ['', b.owner]) assert.equal(browserRecipients(standalone, viewer, query), null)
  for (const change of [{ draftId:b.draft }, { jobId:randomUUID() }, { revision:a.expiresAt },
    { kind:'records' }, { name:'Other' }, { search:'x'.repeat(201) }]) {
    assert.equal(browserRecipients(standalone, a.owner, { ...query, ...change }), null)
  }
  assert.equal(browserRecipients({ ...standalone, missing:true }, a.owner, query), null)
  assert.equal(browserRecipients({ ...standalone, expiresAt:a.updatedAt }, a.owner, query), null)
  const rows = () => browserRecords([a, b])
  let source = rows
  const requests: string[] = []
  const read = previewReads(origin, () => source(), async () => { throw Error('Unexpected service request') })
  const client = createClient(origin, 'fictional-only', {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { fetch: async (input, options) => {
      requests.push(new URL(input instanceof Request ? input.url : input).pathname)
      return read(input, options)
    } },
  })
  const download = (owner = a.owner, id = a.last.id, file = bytes) => currentCheckoutDownload(client, owner, id, file)
  assert.deepEqual(browserCards(null), [])
  assert.deepEqual(browserCards({ ...a, card: b.card }), [])
  assert.deepEqual(browserCards({ ...a, card: { ...a.card, is_soft_deleted: true } }), [])
  assert.equal(readSenderCards(a.owner, browserCards(a)).cards.length, 1)
  assert.throws(() => readSenderCards(b.owner, [a.card]))
  assert.ok(currentPreview(a, a.last))
  assert.equal(await download(), true)
  assert.deepEqual(requests, ['checkout_reviews', 'order_drafts', 'contact_cards', 'order_drafts', 'checkout_reviews']
    .map(name => '/rest/v1/' + name))
  assert.equal(await download(b.owner, b.last.id), true)
  assert.equal(await download(b.owner), false)
  assert.equal(await download(a.owner, b.last.id), false)
  assert.equal(await download(a.owner, a.last.id, Buffer.from('changed')), false)
  a.last.expired = true
  assert.equal(await download(), false)
  assert.equal(currentPreview(a, a.last), false)
  a.last.expired = false
  assert.equal(await download(), true)

  // The child receives a narrow, unchanging copy, never the account or test services.
  const snapshot = previewSnapshot({ ...rows(), accounts: [a, b], saved_designs: [{}] })
  assert.deepEqual(Object.keys(snapshot).sort(), ['checkout_reviews', 'contact_cards', 'order_drafts'])
  const privateInput = rows()
  privateInput.order_drafts[0].order_state = { password: 'forbidden' }
  assert.throws(() => previewSnapshot(privateInput))
  source = () => snapshot
  assert.equal(await download(), true)
  snapshot.checkout_reviews[0].approved_at = new Date().toISOString()
  snapshot.checkout_reviews[0].approval_id = randomUUID()
  assert.equal(await download(), true)
  snapshot.checkout_reviews.push(snapshot.checkout_reviews[0])
  assert.equal(await download(), false)
  source = rows

  const initial = structuredClone(a.last.review)
  for (const change of [{ last_name: 'Changed' }, { is_soft_deleted: true }, { user_id: b.owner }]) {
    const saved = a.card
    a.card = { ...saved, ...change }
    assert.equal(currentPreview(a, a.last), false)
    assert.equal(await download(), false)
    a.card = saved
  }
  a.missing = true
  assert.equal(await download(), false)
  a.missing = false
  const originalDesign = a.state.design
  a.state.design = { designId: randomUUID() }
  assert.equal(currentPreview(a, a.last), false)
  assert.equal(await download(), false)
  a.state.design = originalDesign
  assert.equal(await download(), true)
  let reads = 0
  source = () => {
    if (++reads === 4) a.updatedAt = new Date().toISOString()
    return rows()
  }
  assert.equal(await download(), false)
  source = rows
  assert.equal(currentPreview(a, a.last), false)
  assert.equal(await download(), false)
  assert.deepEqual(a.last.review, initial)
  const next = randomUUID()
  a.last = { id: next, hash, review: previewReceipt(previewDraft(a), next, bytes, a.updatedAt), expired: false }
  assert.ok(currentPreview(a, a.last))
  assert.equal(await download(), true)
  assert.equal(await download(a.owner, initial.preview_id), false)

  const url = origin + '/rest/v1/checkout_reviews?select=*&owner_id=eq.' + a.owner + '&preview_id=eq.' + next
  for (const invalid of [url + '&limit=1', url + '&owner_id=eq.' + b.owner,
    url.replace('owner_id=eq.', 'owner_id=neq.'), url.split('&owner_id')[0],
    url.replace('checkout_reviews', 'other_table'), url.replace(origin, 'https://other.invalid')]) {
    await assert.rejects(read(invalid, {}))
  }
  for (const method of ['POST', 'PATCH', 'DELETE']) await assert.rejects(read(url, { method }))
  assert.equal(await download(), true)
  console.log('Verified fictional preview reads')
}
