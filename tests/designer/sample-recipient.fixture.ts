import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { samplePages } from '../orders/sample-order-cases'
import { mock } from 'node:test'
import { NextRequest } from 'next/server'
import { PDFDocument } from 'pdf-lib'
import { privateSource } from '@/lib/assets/design-source'
import { markRecipientPreview, needsPublication, needsRecipient } from '@/lib/assets/preview-marker'
import { saveOriginal } from '@/lib/assets/private-artwork'
import { previewLifetimeMs } from '@/lib/orders/preview-retention'
import { sampleResults, type SampleReference } from '@/lib/orders/sample-reference'
import type { TextDesignElement } from '@/types/designer'
import { Rehearsal, upload } from '../media/artwork-fixture'
import { element, sample } from './image-samples'
import { Publications } from './publication-fixture'
import { previewExercise, stub } from './image-review.fixture'
import { directory } from './sample-data'

async function run() {
  const local = new Rehearsal()
  const log = new Publications()
  const { read, owners: [a, b], receipts, events, forbidden } = await previewExercise('designer', async () => {
    stub('@/lib/mailing-lists/paused-routes', { callerTables: async () => local.session().db })
    const access = await import('@/lib/assets/artwork-access')
    const open = access.proofArtwork
    stub('@/lib/assets/artwork-access', { ...access, proofArtwork: (req: NextRequest, owner: string) =>
      open(req, owner, { store: local.store, clock: local.clock, publications: log }) })
  }, true)
  const { list, foreign, row, state, violations, reads, offsets, from } = directory(a, b)
  const { createClient } = await import('@/utils/supabase/service')
  Object.assign(createClient(), { from })
  const recipients = await import('@/app/api/designer/recipients/route')
  const preview = await import('@/app/api/design/preview/route')
  const api = 'https://preview.invalid/api/'
  const url = api + 'design/preview'
  const input = upload()
  local.viewer = a
  const saved = await saveOriginal(local.session(a), input.file, input.bytes)
  const image = privateSource(saved.artwork)
  const msg: TextDesignElement = {
    type: 'text', id: 'copy', name: 'Text', content: 'Dear {{first_name}}', fontSize: 22, fontWeight: 'normal',
    x: 40, y: 184, width: 280, height: 36, zIndex: 1,
  }
  const back = { ...msg, id:'back', content:'{{address_line_1}}', x:24, y:25, fontSize:18 }
  const doc = sample([msg], [back])
  const art = sample([msg, element(image.src, { assetId: image.assetId })], [back])
  const now = Date.now()
  local.now = now
  mock.method(Date, 'now', () => local.now)

  function headers(user: string, viewer = user) {
    return { Authorization: 'Bearer ' + user, 'X-YLS-Viewer': viewer, 'Content-Type': 'application/json' }
  }
  async function post(where: 'lookup' | 'proof', body: unknown, status: number, user = a, viewer = user) {
    const lookup = where === 'lookup'
    const endpoint = lookup ? api + 'designer/recipients' : url
    const req = new NextRequest(endpoint, { method:'POST', headers:headers(user, viewer), body:JSON.stringify(body) })
    const response = await (lookup ? recipients : preview).POST(req, {})
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
    const raw = await response.text()
    assert.equal(response.status, status, where + ' status ' + response.status)
    if (status === 200) assert.equal(response.headers.get('X-YLS-Viewer'), 'matched')
    if (status !== 200 || !lookup) assert.doesNotMatch(raw, /Jordan|Example|Fictional|01234|internal|storage|mailing_lists/i)
    assert.doesNotMatch(raw, /private field|Paper Works|555-0100|@example|recipient_id|data_source|additional_data|created_by/i)
    return JSON.parse(raw)
  }

  type File = typeof receipts[number]
  const metadata = (file: File) => (file.options as { metadata: Record<string, string> }).metadata
  const fileId = (file: File) => file.path.split('/').pop()!.split('.')[0]
  async function get(file: File, status: number, user = a) {
    const response = await read(new NextRequest(url + '?id=' + fileId(file), {
      headers: events.cookie === undefined ? headers(user) : {},
    }), {})
    assert.equal(response.status, status)
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
    assert.equal(response.headers.has('location'), false)
    if (status === 200) assert.deepEqual(Buffer.from(await response.arrayBuffer()), file.bytes)
    else assert.doesNotMatch(await response.text(), /%PDF|Jordan|Fictional|internal|sha256|storage/i)
  }

  assert.deepEqual((await post('lookup', { kind:'lists' }, 200)).lists, [{ id:list.id, name:list.name }])
  const query = { kind:'records', listId:list.id }
  await post('lookup', { ...query, listId:foreign.id }, 404)
  await post('lookup', query, 404, b)
  await post('lookup', query, 409, a, b)
  await post('lookup', query, 401, randomUUID())
  await post('lookup', { ...query, owner:a }, 400)
  await post('lookup', { ...query, search:' '.repeat(201) }, 400)
  assert.deepEqual((await post('lookup', { ...query, search:'(Jordan),%' }, 200)).records, [])
  assert.equal((await post('lookup', query, 200)).records.length, 25)
  offsets.length = 0
  const found = sampleResults.parse(await post('lookup', { ...query, search:'  JorDAN  ' }, 200))
  assert.deepEqual(offsets, [0,500,0])
  const [choice] = found.records
  assert.equal(found.records.length, 1)
  assert.equal(choice.addressLine2, row.address_line2)
  assert.equal(choice.zipCode, '01234')
  const ref: SampleReference = choice.recipient
  assert.ok(ref.kind === 'records' && ref.recordId === row.id && ref.listId === list.id)
  for (const fault of ['partial','repeat','fail'] as const) {
    state[fault] = true
    await post('lookup', query, 503)
    state[fault] = false
  }
  state.changedJoin = true
  await post('lookup', query, 409)
  state.changedJoin = false
  state.afterLookup = () => { state.archived = true }
  await post('lookup', query, 409)
  state.afterLookup = undefined
  state.archived = false

  const order = { recipient: ref, designState: doc }
  const before = reads.length
  await post('proof', order, 409, a, b)
  await post('proof', { ...order, recipient:choice }, 400)
  await post('proof', { ...order, recipient:{ ...ref, firstName:'Wrong' } }, 400)
  await post('proof', { ...order, sampleData:{} }, 400)
  await post('proof', { ...order, sender:{ firstName:'Wrong' } }, 400)
  assert.equal(reads.length, before)
  await post('proof', order, 409, b)
  for (const change of [{ listId:foreign.id }, { recordId:randomUUID() }, { fingerprint:'a'.repeat(64) }]) {
    await post('proof', { ...order, recipient:{ ...ref, ...change } }, 409)
  }
  assert.equal(receipts.length, 0)
  const result = await post('proof', order, 200)
  const first = receipts[0]
  assert.equal(result.pdfUrl, '/api/design/preview?id=' + fileId(first))
  const pdf = await PDFDocument.load(first.bytes)
  assert.equal(pdf.getPageCount(), 2)
  assert.ok(needsRecipient(first.bytes) && !needsPublication(first.bytes))
  const marked = await PDFDocument.create()
  markRecipientPreview(marked)
  assert.ok(needsRecipient(await marked.save()))
  const labels = metadata(first), original = labels.yls_sample
  assert.deepEqual(JSON.parse(Buffer.from(original.split('.')[0], 'base64url').toString()), ref)
  function verifyPages(bytes: Uint8Array) {
    if (!process.argv.includes('--check-text')) return
    assert.deepEqual(samplePages(bytes), ['Dear Jordan', '10 Fictional Road'])
    console.log('PASS exact fictional name on front and street on back')
  }
  verifyPages(first.bytes)
  await get(first, 200)
  await get(first, 404, b)
  events.cookie = a
  await get(first, 200)
  events.afterDownload = () => { events.cookie = b }
  await get(first, 404)
  events.cookie = null
  events.afterDownload = undefined
  await get(first, 401)
  events.cookie = undefined
  delete labels.yls_sample
  await get(first, 404)
  labels.yls_sample = original.slice(0,-1) + (original.endsWith('0') ? '1' : '0')
  await get(first, 404)
  labels.yls_sample = original

  for (const field of ['first_name','address_line2','phone','email'] as const) {
    const previous = row[field]
    row[field] = 'Changed'
    await post('proof', order, 409)
    await get(first, 404)
    row[field] = previous
  }
  // A record edit need not advance the list revision. Simulate it after
  // the initial row response, then require a fresh sample for a newer copy.
  const name = row.first_name
  state.afterLookup = () => { row.first_name = 'Another' }
  await get(first, 404)
  row.first_name = name
  await post('lookup', { ...query, search:'Jordan' }, 409)
  state.afterLookup = undefined
  row.first_name = name
  const rowRevision = row.updated_at
  row.updated_at = new Date(now).toISOString()
  await post('proof', order, 409)
  await get(first, 404)
  const current = (await post('lookup', { ...query, search:'Jordan' }, 200)).records[0]
  assert.notEqual(current.recipient.fingerprint, ref.fingerprint)
  await post('proof', { ...order, recipient: current.recipient }, 200)
  await get(receipts.at(-1)!, 200)
  row.updated_at = rowRevision
  await get(first, 200)
  const revision = list.updated_at
  list.updated_at = new Date(now).toISOString()
  await get(first, 404)
  list.updated_at = revision
  for (const change of [{is_active:false}, {purchase_count:1}, {source_type:'purchased'}, {created_by:b}]) {
    const prior = { ...list }
    Object.assign(list, change)
    await post('proof', order, 409)
    await get(first, 404)
    Object.assign(list, prior)
  }
  row.status = 'doNotContact'
  await get(first, 404)
  row.status = 'active'
  events.afterUpload = () => { state.suppressed = true }
  await post('proof', order, 409)
  events.afterUpload = undefined
  await get(receipts.at(-1)!, 404)
  await post('proof', order, 409)
  await post('lookup', { ...query, search:'Jordan' }, 409)
  state.suppressed = false
  events.afterDownload = () => { state.suppressed = true }
  await get(first, 404)
  events.afterDownload = undefined
  state.suppressed = false
  await get(first, 200)

  await post('proof', { ...order, designState:art }, 200)
  const second = receipts.at(-1)!
  verifyPages(second.bytes)
  assert.ok(needsPublication(second.bytes) && needsRecipient(second.bytes))
  await get(second, 200)
  const entry = log.rows.get(second.path)
  assert.ok(entry && entry.status === 'confirmed')
  state.afterLookup = () => { log.rows.delete(second.path) }
  await get(second, 404)
  state.afterLookup = undefined
  log.rows.set(second.path, entry)
  await get(second, 200)
  const [[objectPath, originalArt]] = local.store.objects
  state.afterLookup = () => { local.store.objects.delete(objectPath) }
  await get(second, 404)
  state.afterLookup = undefined
  local.store.objects.set(objectPath, originalArt)
  await get(second, 200)
  const savedLabels = { ...metadata(second) }
  metadata(second).yls_sample = original
  await get(second, 404)
  Object.assign(metadata(second), savedLabels)
  delete metadata(second).yls_publication
  await get(second, 404)
  Object.assign(metadata(second), savedLabels)
  events.afterUpload = () => { state.suppressed = true }
  await post('proof', { ...order, designState:art }, 409)
  const interrupted = receipts.at(-1)!
  assert.equal(log.rows.get(interrupted.path)?.status, 'pending')
  events.afterUpload = undefined
  state.suppressed = false
  await get(interrupted, 404)
  const bytes = first.bytes
  first.bytes = Buffer.concat([bytes, Buffer.from('\n')])
  await get(first, 404)
  first.bytes = bytes
  state.suppressed = true
  await get(second, 404)
  state.suppressed = false
  await get(second, 200)
  local.now = now + previewLifetimeMs - 1
  await get(first, 200)
  local.now++
  await get(first, 404)
  assert.deepEqual(violations, [])
  assert.deepEqual(forbidden, [])
  local.assertSingle()
  console.log('PASS private selection, current recipient, text and image proofs, withdrawal and expiry')
}

run().catch(error => { console.error(error); process.exitCode = 1 })
