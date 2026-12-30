import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { NextRequest } from 'next/server'
import { PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream } from 'pdf-lib'
import { register } from 'tsconfig-paths'
import { postcardIssue } from '@/lib/orders/postcard-4x6'
import { textMessages } from '@/components/designer/text-review'
import type { DesignerDocument, QrDesignElement, TableDesignElement, TextDesignElement } from '@/types/designer'
import { sampleCard } from '../orders/postcard-sample'
import { element, imageData, malformedImage, pixel, sample } from './image-samples'

const owners = [randomUUID(), randomUUID()]
const expectedError = 'Check every image and QR code on both sides. Replace missing artwork before viewing the proof.'
const uploadOptions = { contentType: 'application/pdf', upsert: false, metadata: { yls_preview: 'temporary-v1' } }
const receipts: { path: string; bytes: Buffer; options: unknown }[] = []
const buckets: string[] = []
const createdAt = new Map<string, string>()
const registered: { owner: string; proofId: string; bytes: Buffer; pages: number }[] = []
const forbidden: string[] = []
const authenticated: string[] = []

function rejectAction(action: string): never {
  forbidden.push(action)
  throw new Error('Unexpected action during isolated preview')
}

const revision = '2026-12-01T10:00:00.000Z'
const events: {
  afterUpload?: () => void
  afterDownload?: () => void
  afterSelection?: () => void
  afterRegistration?: () => void
  signal?: AbortSignal
  cookie?: string | null
  senderBinding?: string
  replaced?: boolean
} = {}
let senderReads = 0

const db = {
  from: () => rejectAction('database write or read'),
  rpc: () => rejectAction('database procedure'),
  storage: {
    from: (bucket: string) => {
      buckets.push(bucket)
      return {
        info: async (name: string) => {
          const saved = receipts.find(item => item.path === name)
          if (!saved) return { error: { statusCode: '404' } }
          const { metadata } = saved.options as { metadata: Record<string, string> }
          const fields = Object.entries(metadata).map(([key, value]) =>
            [key.replace(/_([a-z])/g, (_, initial) => initial.toUpperCase()), value])
          return { data: { name, bucketId: bucket, createdAt: createdAt.get(name), metadata: Object.fromEntries(fields) } }
        },
        download: async (name: string) => {
          const saved = receipts.find(item => item.path === name)
          if (!saved) return { error: { statusCode: '404' } }
          const data = new Blob([Uint8Array.from(saved.bytes)], { type: 'application/pdf' })
          events.afterDownload?.()
          return { data }
        },
        upload: async (path: string, bytes: Buffer, options: unknown) => {
          receipts.push({ path, bytes: Buffer.from(bytes), options })
          createdAt.set(path, new Date(Date.now()).toISOString())
          events.afterUpload?.()
          return { data: { path }, error: null }
        },
      }
    },
  },
}

function draftFor(owner: string, doc: DesignerDocument) {
  const id = randomUUID()
  return {
    id, user_id: owner,
    order_state: {
      orderId: id,
      designAndContent: { design: { designJson: doc }, contactCard: sampleCard(owner, randomUUID()) },
    },
  }
}

type Draft = ReturnType<typeof draftFor>
let draft: Draft

export function stub(name: string, exports: object) {
  const id = require.resolve(name)
  require.cache[id] = { id, filename: id, loaded: true, exports } as NodeModule
}

function offline(reopen: boolean) {
  register({ baseUrl: process.cwd(), paths: {
    '@/*': ['./*'], 'server-only': ['node_modules/next/dist/compiled/server-only/empty.js'],
  } })
  globalThis.fetch = async () => rejectAction('URL fetch')
  stub('@/utils/supabase/server', {
    createClient: () => {
      if (!reopen || events.cookie === undefined) return rejectAction('cookie fallback')
      return { auth: { getUser: async () => ({
        data: { user: events.cookie ? { id: events.cookie } : null }, error: null,
      }) } }
    },
  })
  stub('@/utils/supabase/service', {
    createClient: () => db,
    createServiceClient: () => ({ auth: {
      getUser: async (token: string) => {
        authenticated.push(token)
        return { data: { user: owners.some(id => id === token) ? { id: token } : null }, error: null }
      },
    } }),
  })
  if (!reopen) stub('@/lib/orders/temporary-preview', { readTemporaryPreview: () => () => rejectAction('preview read') })

  // Only simulate prerequisites to reach the real checkout renderer. The actual
  // 4 x 6 print qualification still excludes images and QR codes, checked below.
  stub('@/lib/orders/draft-access', { draftIdle: async (client: unknown, owner: string, draftId: string) =>
    client === db && owner === draft.user_id && draftId === draft.id })
  stub('@/lib/orders/pricing-config', { loadPricingConfig: async () => ({}) })
  stub('@/lib/orders/trusted-checkout', {
    loadTrustedCheckout: async (client: unknown, owner: string, state: unknown, _: unknown, submit: boolean) => {
      assert.equal(client, db)
      assert.equal(owner, draft.user_id)
      assert.equal(state, draft.order_state)
      assert.equal(submit, false)
      return { ok: true, snapshot: state, pricing: {} }
    },
  })
  stub('@/lib/orders/checkout-review', {
    currentCheckoutDownload: async (client: unknown, owner: string, id: string, bytes: Uint8Array) => {
      const row = registered.at(-1)
      return !events.replaced && client === db && row?.owner === owner && row.proofId === id && row.bytes.equals(bytes)
    },
    designSender: async () => {
      if (++senderReads === 2) events.afterSelection?.()
      return { revision, sender: draft.order_state.designAndContent.contactCard, binding: () => events.senderBinding ?? 'c'.repeat(64) }
    },
    activeDraft: async (client: unknown, owner: string, id: string) =>
      client === db && owner === draft.user_id && draft.id === id ? draft : null,
    sameInputs: (saved: Draft, state: unknown) => isDeepStrictEqual(saved.order_state, state),
    registerSample: async (client: unknown, saved: Draft, _: unknown, proofId: string, bytes: Uint8Array,
      pages: number, _issued: string, verify: () => Promise<void>) => {
      events.afterSelection?.()
      await verify()
      registered.push({ owner: saved.user_id, proofId, bytes: Buffer.from(bytes), pages })
      events.afterRegistration?.()
      return client === db && saved === draft
    },
    reviewAgain: 'Review the saved draft.',
  })
}

function qr(value: string): QrDesignElement {
  return {
    id: 'qr', name: 'Fictional code', type: 'qr', x: 28, y: 32, width: 100, height: 100, zIndex: 1,
    value, foreground: '#000000', background: '#ffffff',
  }
}

async function imageDimensions(bytes: Buffer) {
  const pdf = await PDFDocument.load(bytes)
  return pdf.getPages().map(page => {
    const resources = page.node.Resources()
    assert.ok(resources)
    const objects = resources.lookup(PDFName.of('XObject'), PDFDict)
    return objects.values().map(ref => {
      const stream = pdf.context.lookup(ref)
      assert.ok(stream instanceof PDFRawStream)
      const { dict } = stream
      assert.equal(dict.lookup(PDFName.of('Subtype'), PDFName).toString(), '/Image')
      return ['Width', 'Height'].map(key => dict.lookup(PDFName.of(key), PDFNumber).asNumber())
    })
  })
}

export async function previewExercise(kind: string, prepare?: () => Promise<void>, reopen = false) {
  offline(reopen)
  await prepare?.()
  assert.ok(kind === 'checkout' || kind === 'designer')
  const checkout = kind === 'checkout'
  const path = checkout ? '/api/orders/proof' : '/api/design/preview'
  const { POST, GET } = checkout
    ? await import('@/app/api/orders/proof/route')
    : await import('@/app/api/design/preview/route')

  async function post(owner: string, doc: DesignerDocument, viewer?: string | null) {
    draft = draftFor(owner, JSON.parse(JSON.stringify(doc)))
    senderReads = 0
    const link = { draftId: draft.id, revision, senderId: draft.order_state.designAndContent.contactCard.contactCardId }
    const body = checkout ? { orderState: draft.order_state } : {
      designState: doc, draft: events.afterSelection ? link : undefined,
    }
    const count = authenticated.length
    const response = await POST(new NextRequest('https://preview.invalid' + path, {
      method: 'POST', headers: {
        authorization: 'Bearer ' + owner, 'content-type': 'application/json',
        ...(viewer ? { 'X-YLS-Viewer': viewer } : {}),
      },
      body: JSON.stringify(body), signal: events.signal,
    }), {})
    if (viewer === undefined) assert.deepEqual(authenticated.slice(count), [owner])
    else {
      assert.ok(authenticated.length > count)
      assert.ok(authenticated.slice(count).every(id => id === owner))
    }
    assert.deepEqual(forbidden, [])
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
    return response
  }

  return { checkout, post, read: GET, forbidden, owners, receipts, buckets, registered, events, expectedError, imageDimensions }
}

async function run() {
  const kind = process.argv[2]
  const { checkout, post } = await previewExercise(kind)
  const path = checkout ? '/api/orders/proof' : '/api/design/preview'

  async function invalid(owner: string, doc: DesignerDocument, label: string, message: string = expectedError) {
    const before = [buckets.length, receipts.length, registered.length]
    const response = await post(owner, doc)
    assert.equal(response.status, 400, label)
    assert.deepEqual(await response.json(), { error: message }, label)
    assert.deepEqual([buckets.length, receipts.length, registered.length], before, label)
  }

  assert.match(postcardIssue(sample([element()])) ?? '', /static text or simple unrotated shapes/)
  assert.match(postcardIssue(sample([qr('Fictional')])) ?? '', /static text or simple unrotated shapes/)

  for (const side of ['front', 'back'] as const) {
    const owner = side === 'front' ? owners[0] : owners[1]
    const line: TextDesignElement = {
      type: 'text', id: 'copy', name: 'Text', content: 'Dear guest', fontSize: 22, fontWeight: 'normal',
      x: 40, y: 100, width: 280, height: 36, zIndex: 1,
    }
    for (const [reason, changes] of [
      ['field', { content: 'Dear {{first_name}}' }],
      ['field', { content: 'Supply {{missing}}' }],
      ['property', { content: '{{property_address}}' }],
      ['fit', { content: 'One line\nAnd another' }],
      ['fit', { content: 'Verylongrecipient'.repeat(6) }],
      ['font', { fontFamily: 'handwriting' }],
      ['glyph', { content: 'X \u{1f333}' }],
      ['visibility', { opacity: 0 }],
    ] as const) {
      const doc: DesignerDocument = { ...sample(), formatId: 'letter_8_5x11', orientation: 'portrait' }
      doc.pages[side] = [{ ...line, ...changes }]
      await invalid(owner, doc, side + ' ' + reason, textMessages[reason])
    }
    const table: TableDesignElement = {
      type: 'table', id: 'grid', name: 'Table', rows: 2, columns: 2, cells: [['Name', 'Value'], ['One', 'Two']],
      x: 40, y: 100, width: 240, height: 64, zIndex: 1,
    }
    for (const [reason, cells] of [
      ['table', [['Label'], ['Phone', '{{sender_phone}}']]],
      ['field', [['Label', 'Value'], ['Name', '{{first_name}}']]],
      ['cell', [['Label', 'Value'], ['Name', 'W'.repeat(46)]]],
      ['property', [['Label', 'Value'], ['Location', '{{property_address}}']]],
    ] as const) {
      const doc: DesignerDocument = { ...sample(), formatId: 'letter_8_5x11', orientation: 'portrait' }
      doc.pages[side] = [{ ...table, cells: cells.map(row => [...row]) }]
      await invalid(owner, doc, side + ' table ' + reason, textMessages[reason])
    }
    const remote = 'https://artwork.invalid/fictional.png'
    for (const [label, item] of [
      ['missing source', element(pixel, { src: undefined })],
      ['damaged PNG', element(malformedImage)],
      ['remote URL', element(remote)],
      ['unresolved asset', element(pixel, { assetId: randomUUID() })],
      ['different original URL', element(pixel, { sourceUrl: remote })],
      ['empty QR', qr('  ')],
      ['broken QR field', qr('dear-{{first_name}}}')],
      ['faint QR', { ...qr('Fictional'), foreground: '#fefefe' }],
      ['small QR', { ...qr('Fictional'), width: 18 }],
      ['QR encoder capacity exceeded', qr('x'.repeat(3500))],
    ] as const) {
      const doc = sample([element()], [element()])
      doc.pages[side] = [item]
      await invalid(owner, doc, side + ' ' + label)
    }
    const obscured = { ...sample(), formatId: 'postcard_6x9' as const }
    obscured.pages[side] = [qr('Fictional'), {
      id: 'cover', name: 'Rectangle', type: 'graphic', shape: 'rectangle', fill: '#ffffff',
      x: 36, y: 40, width: 80, height: 80, zIndex: 2,
    }]
    await invalid(owner, obscured, 'obscured QR')
    const overflow = sample()
    // Clear both address areas on the back so this exercises the text check.
    const x = side === 'back' ? 325 : 70
    overflow.pages[side] = [{ ...qr('Fictional'), x, y: 85, width: 90, height: 90 }, {
      ...line, x, y: 55, width: 125, height: 20, fontSize: 16, zIndex: 2,
      content: 'AAA\nBBB\nCCC\nDDD\nEEE\nFFF',
    }]
    await invalid(owner, overflow, side + ' overflow above code', textMessages.fit)
    if (side === 'back') {
      await invalid(owner, sample([], [{ ...qr('Fictional'), x: 70, y: 80 }]), 'QR in return address')
      await invalid(owner, sample([], [{ ...qr('Fictional'), x, y: 95, width: 90, height: 90 }]), 'QR in long address')
    }
    for (const src of ['', malformedImage, remote]) {
      const doc = sample([element()], [element()])
      doc.backgrounds = { [side]: { image: { src, fit: 'cover' } } }
      await invalid(owner, doc, side + ' invalid background')
    }
  }

  for (const [index, owner] of owners.entries()) {
    const pngWidth = 12 + index, jpegHeight = 22 + index
    const png = await imageData(pngWidth, 8)
    const jpeg = await imageData(17, jpegHeight, 'jpeg')
    const doc = sample([element(png)])
    doc.backgrounds = { back: { image: { src: jpeg, fit: 'cover' } } }
    const response = await post(owner, doc)
    assert.equal(response.status, 200)
    const body = await response.json()
    const id = checkout ? body.proofId : body.previewId
    assert.match(id, /^[a-f0-9-]{36}$/)
    assert.equal(checkout ? body.proofUrl : body.pdfUrl, path + '?id=' + id)
    assert.equal(receipts.length, index + 1)
    assert.equal(buckets.length, receipts.length)
    assert.equal(buckets[index], 'design-previews')
    const receipt = receipts[index]
    assert.equal(receipt.path, owner + (checkout ? '/proofs/' : '/') + id + '.pdf')
    assert.deepEqual(receipt.options, uploadOptions)
    assert.deepEqual(await imageDimensions(receipt.bytes), [[[pngWidth, 8]], [[17, jpegHeight]]])
    assert.equal(registered.length, checkout ? receipts.length : 0)
    if (checkout) assert.deepEqual(registered[index], { owner, proofId: id, bytes: receipt.bytes, pages: 2 })
    else assert.equal(body.pageCount, 2)

    // Reusing the same element ID cannot recover the other viewer's bytes.
    await invalid(owners[1 - index], sample([element('')]), 'other viewer missing source')
    await invalid(owners[1 - index], sample([element(png, { assetId: id })]), 'other viewer unresolved ID')
  }
  console.log('Verified offline image review for ' + kind)
}

if (require.main === module) run().catch(error => {
  console.error(error)
  process.exitCode = 1
})
