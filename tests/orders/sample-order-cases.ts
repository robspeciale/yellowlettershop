// Fictional saved wizard state backing the real recipient and proof lookups.
import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { senderRow, senderSelection } from './sender-card.fixture'

export function samplePages(bytes: Uint8Array): string[] {
  // This opt-in check uses the installed ESM reader in a fresh Node process.
  // Only the in-memory synthetic PDF travels over stdin.
  return JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', `
    import { readFileSync } from 'node:fs'
    import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
    const job = getDocument({ data: new Uint8Array(readFileSync(0)), verbosity:0, useSystemFonts:false })
    try {
      const doc = await job.promise
      const pages = []
      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i)
        const { items } = await page.getTextContent()
        pages.push(items.map(item => item.str).join('').trim())
      }
      process.stdout.write(JSON.stringify(pages))
    } finally { await job.destroy() }
  `], { input:bytes, encoding:'utf8', windowsHide:true, timeout:15000 }))
}

export function sampleOrder(owner: string, jobId: string, timestamp: string, manual: object[]) {
  const draftId = randomUUID()
  const revision = new Date().toISOString()
  const state = {
    orderId: draftId, step: 3, isDraft: true,
    listData: { totalRecords: 3, useMailingData: true, manualRecords: manual },
    columnMapping: { recordCount: 3, mappedFields: {
      first_name: 'given', last_name: 'family', address_line_1: 'street', address_line_2: 'unit',
      city: 'city', state: 'state', zip_code: 'postal', email: 'email', phone: 'phone',
    } },
    addressValidation: {
      orderId: jobId, validationMode: 'live', validatedAt: timestamp, totalRecords: 3,
      deliverableRecords: 2, undeliverableRecords: 1,
    },
  }
  const order = {
    id: draftId, user_id: owner, status: 'active',
    updated_at: revision, expires_at: new Date(Date.now() + 86_400_000).toISOString(),
    order_state: state as Record<string, unknown>,
  }
  const now = { order, held: '', change: '', reads: 0 }

  let contact: ReturnType<typeof senderRow> | undefined
  function lookup(table: string | undefined, q: URLSearchParams) {
    if (table === 'contact_cards') {
      assert.ok(contact)
      assert.equal(q.get('id'), 'eq.' + contact.id)
      assert.equal(q.get('user_id'), 'eq.' + owner)
      assert.equal(q.get('is_soft_deleted'), 'eq.false')
      return [contact]
    }
    if (table === 'order_drafts') {
      assert.equal(q.get('status'), 'eq.active')
      assert.ok(q.has('user_id') && q.has('id'))
      if (q.get('user_id') !== 'eq.' + owner || q.get('id') !== 'eq.' + draftId) return []
      if (now.change && ++now.reads > 1) {
        if (now.change === 'revision') return [{ ...order, updated_at: timestamp }]
        return [{ ...order, order_state: { ...order.order_state, step: 4 } }]
      }
      return [order]
    }
    if (table === 'checkout_attempts' || table === 'orders') {
      const attempt = table === 'checkout_attempts'
      assert.equal(q.get(attempt ? 'owner_id' : 'created_by'), 'eq.' + owner)
      assert.equal(q.get(attempt ? 'draft_id' : 'metadata->>checkout_draft_id'), 'eq.' + draftId)
      return now.held === table ? [{ id: randomUUID(), stripe_payment_intent_id: 'pi_Example' }] : []
    }
  }

  async function check(read: Awaited<ReturnType<typeof import('./validation-projections').createProjectionCheck>>) {
    for (const patch of [
      { orderId: randomUUID() }, { validationJobId: randomUUID() }, { validationReview: state.addressValidation },
      { addressValidation: { ...state.addressValidation, validatedAt: revision } },
      { listData: { ...state.listData, manualRecords: [...manual].reverse() } },
      { listData: { ...state.listData, manualRecords: [{ ...manual[0], unit: '99' }, ...manual.slice(1)] } },
      { listData: { ...state.listData, dataSource: 'melissa_data' } },
    ]) {
      order.order_state = { ...state, ...patch }
      await read('recipients', 409)
    }
    order.order_state = state
    for (const hold of ['orders', 'checkout_attempts']) {
      now.held = hold
      await read('recipients', 409)
    }
    now.held = ''
    for (const change of ['revision', 'state']) {
      now.change = change
      now.reads = 0
      await read('recipients', 409)
      assert.equal(now.reads, 2)
    }
    now.change = ''
    for (const change of [
      { user_id: randomUUID() }, { id: randomUUID() }, { status: 'submitted' }, { expires_at: timestamp },
    ]) {
      const saved = { ...order }
      Object.assign(order, change)
      await read('recipients', 404)
      Object.assign(order, saved)
    }
    await read('recipients', 404, { draftId: randomUUID() })
    await read('recipients', 409, { revision: timestamp })
    await read('recipients', 409, { id: randomUUID() })
  }

  async function checkReference(
    db: ReturnType<typeof import('@/utils/supabase/service').createClient>, choice: unknown,
  ) {
    const { NextRequest } = await import('next/server')
    const { PDFDocument } = await import('pdf-lib')
    const { markRecipientPreview } = await import('@/lib/assets/preview-marker')
    const { sampleReference } = await import('@/lib/orders/sample-reference')
    const { resolveSample } = await import('@/lib/orders/sample-recipient')
    const { currentSample, sampleMetadata } = await import('@/lib/orders/sample-proof')
    const ref = sampleReference.parse(choice)
    assert.ok(ref.kind === 'order')
    const req = new NextRequest('https://preview.invalid/api/design/preview', {
      headers:{ Authorization: 'Bearer ' + owner },
    })
    const scope = { req, db, owner }
    const original = await resolveSample(scope, ref)
    assert.equal(original?.details.addressLine1, '12 Example Ave')
    assert.equal(original?.details.zipCode, '01234-1234')
    assert.equal(await resolveSample(scope, { ...ref, index:0 }), null)
    assert.equal(await resolveSample(scope, { ...ref, index:2 }), null)
    assert.equal(await resolveSample(scope, { ...ref, jobId:randomUUID() }), null)
    const doc = await PDFDocument.create()
    doc.addPage()
    markRecipientPreview(doc)
    const file = { owner, id:randomUUID(), bytes:await doc.save(), sender:'e'.repeat(64) }
    const metadata = sampleMetadata(file, ref)
    const current = () => currentSample(req, db, file, metadata)
    assert.equal(await current(), true)
    assert.equal(await currentSample(req, db, { ...file, sender:undefined }, metadata), false)
    assert.equal(await currentSample(req, db, { ...file, id:randomUUID() }, metadata), false)
    for (const held of ['checkout_attempts', 'orders']) {
      now.held = held
      assert.equal(await current(), false)
    }
    now.held = ''
    const beforeEdit = order.order_state
    order.order_state = { ...beforeEdit, step:4 }
    assert.equal(await current(), false)
    order.order_state = beforeEdit
    assert.equal(await current(), true)
    return current
  }

  async function renderLinked(
    db: ReturnType<typeof import('@/utils/supabase/service').createClient>,
    read: Parameters<typeof check>[0], changeRecord: (changed: boolean) => void,
  ) {
    const { NextRequest } = await import('next/server')
    const { sample } = await import('../designer/image-samples')
    const { POST, GET } = await import('@/app/api/design/preview/route')
    const { PROOF_BUCKET } = await import('@/lib/orders/proof-storage')
    const { needsRecipient } = await import('@/lib/assets/preview-marker')
    const sender = senderSelection(owner, randomUUID())
    contact = senderRow(sender.contactCardData)
    const original = order.order_state
    order.order_state = { ...original, contactCard:sender }
    const made: { path:string; bytes:Buffer; meta: Record<string,string> }[] = []
    const bucket = {
      async upload(path: string, bytes: Buffer, opts: { metadata: Record<string, string> }) {
        assert.ok(path.startsWith(owner + '/'))
        const meta = Object.fromEntries(Object.entries(opts.metadata).map(([key, value]) =>
          [key.replace(/_([a-z])/g, (_, next) => next.toUpperCase()), value]))
        made.push({ path, bytes, meta })
        return { error:null }
      },
      async info(path: string) {
        const file = made.find(item => item.path === path)
        if (!file) return { error:{statusCode:404} }
        return { data:{ name:path, createdAt:revision, bucketId:PROOF_BUCKET, metadata:file.meta } }
      },
      async download(path:string) {
        const file = made.find(item => item.path === path)
        assert.ok(file)
        return { data:new Blob([new Uint8Array(file.bytes)], {type:'application/pdf'}) }
      },
    }
    const storage = Object.getOwnPropertyDescriptor(db, 'storage')
    Object.defineProperty(db, 'storage', { configurable:true, value:{
      from(name:string) { assert.equal(name, PROOF_BUCKET); return bucket },
    } })
    try {
      const ref = (await read('recipients', 200)).records[1].recipient
      const draft = {draftId, revision, senderId:sender.contactCardId}
      const url = 'http://localhost/api/design/preview'
      const headers = { authorization:'Bearer ' + owner, 'X-YLS-Viewer':owner }
      const designState = sample([{
        type:'text', id:'line', name:'Address', content:'{{first_name}}  {{address_line_1}}',
        x:40, y:110, width:440, height:46, fontSize:16, fontWeight:'normal', zIndex:1,
      }])
      const render = (source?: typeof draft) => POST(new NextRequest(url, {
        method:'POST', headers, body:JSON.stringify({ designState, recipient:ref, draft:source }),
      }), {})
      assert.equal((await render()).status, 409)
      assert.equal((await render({ ...draft, senderId:randomUUID() })).status, 409)
      assert.equal((await render({ ...draft, revision:timestamp })).status, 400)
      assert.equal(made.length, 0)
      const response = await render(draft)
      assert.equal(response.status, 200)
      const data = await response.json()
      assert.equal(data.pdfUrl, '/api/design/preview?id=' + data.previewId)
      const [file] = made
      assert.equal(made.length, 1)
      assert.equal(file.meta.ylsDraft, draftId)
      assert.ok(file.meta.ylsSample && file.meta.ylsBinding && needsRecipient(file.bytes))
      if (process.argv.includes('--check-text')) {
        const pages = samplePages(file.bytes)
        assert.equal(pages.length, 2)
        assert.match(pages[0], /Fictional\s+12 Example Ave/)
        assert.match(pages[1], /100 EXAMPLE WAY/)
        assert.doesNotMatch(pages.join(' '), /10 Example Ave|11 Example Ave|private-phone|@example/)
        console.log('PASS verified recipient on front and selected return address on back')
      }
      const open = async (status:number) => {
        const res = await GET(new NextRequest('http://localhost' + data.pdfUrl, { headers }), {})
        assert.equal(res.status, status)
        if (status === 200) assert.deepEqual(Buffer.from(await res.arrayBuffer()), file.bytes)
        else assert.doesNotMatch(await res.text(), /%PDF|Example|Fictional|02108/)
      }
      await open(200)
      const current = contact
      contact = { ...current, last_name:'Changed' }
      await open(404)
      contact = current
      changeRecord(true)
      await open(404)
      assert.equal((await render(draft)).status, 409)
      changeRecord(false)
      await open(200)
      assert.equal(made.length, 1)
    } finally {
      order.order_state = original
      contact = undefined
      changeRecord(false)
      if (storage) Object.defineProperty(db, 'storage', storage)
      else Reflect.deleteProperty(db, 'storage')
    }
  }

  const useList = (selectedListId: string) => {
    order.order_state = { ...state, listData: { selectedListId, totalRecords: 3, useMailingData: true } }
  }
  return { lookup, check, checkReference, renderLinked, useList, link: { draftId, revision } }
}
