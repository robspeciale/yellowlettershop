import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { mock } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { JSDOM } from 'jsdom'
import { heldListSelection, sampleSelection } from './sample-selection'
import { after, before, describe, it } from 'mocha'
import { createElement } from 'react'
import * as client from '../../utils/supabase/client'
import * as renderer from '../../components/designer/preview/pdf-render'
import type { OrderState } from '@/types/orders'
import { senderSelection } from '../orders/sender-card.fixture'
import { createDesignerDocument } from '../../components/designer/designer-templates'

const endpoint = '/api/designer/recipients'
const reply = (body: object) => Response.json(body, { headers: { 'X-YLS-Viewer': 'matched' } })

describe('Designer print preview', () => {
  const globals = [
    'window', 'document', 'Node', 'NodeFilter', 'HTMLElement', 'HTMLInputElement',
    'MutationObserver', 'CustomEvent', 'getComputedStyle',
  ] as const
  let dom: JSDOM
  let original: PropertyDescriptorMap
  let testing: typeof import('@testing-library/react/pure')
  let previewModule: typeof import('../../components/designer/preview-modal')

  // React DOM and Radix detect the document when their modules load. Keep
  // their cold initialization separate from the timed proof interactions.
  before(async () => {
    original = Object.getOwnPropertyDescriptors(globalThis)
    dom = new JSDOM('<!doctype html><body></body>', { url: 'http://localhost:3010' })
    for (const key of globals) {
      Object.defineProperty(globalThis, key, { configurable: true, value: dom.window[key] })
    }
    testing = await import('@testing-library/react/pure')
    previewModule = await import('../../components/designer/preview-modal')
  })

  after(() => {
    dom?.window.close()
    for (const key of globals) {
      if (original[key]) Object.defineProperty(globalThis, key, original[key])
      else Reflect.deleteProperty(globalThis, key)
    }
  })

  it('ignores late results after a switch and rejects unmatched or repeated records', async function () {
    this.timeout(14000)
    await sampleSelection(testing, previewModule)
  })

  it('keeps the list switch available and requires reselection after a held sample', async function () {
    this.timeout(12000)
    await heldListSelection(testing, previewModule)
  })

  it('explains incomplete artwork and keeps technical error details private', async () => {
    const { render, fireEvent } = testing
    const supabase = mock.method(client, 'createClient', () => ({
      auth: { getSession: async () => ({ data: { session: null } }) },
    }))
    const fetchMock = mock.method(globalThis, 'fetch', async () => {
      throw Error('Unexpected request')
    })
    const message = 'Check every image and QR code on both sides. Replace missing artwork before viewing the proof.'
    const textErrors = [
      'Text does not fit. Widen or deepen its box, shorten the text or reduce the font size.',
      'Check the personalization fields and preview the design with the intended recipient.',
      'Property Address needs a verified property field. Check the address source before using this design.',
    ]
    try {
      for (const error of [message, ...textErrors, 'internal detail']) {
        let closed = 0
        const view = render(createElement(previewModule.PreviewModal, {
          request: async path => path === endpoint ? reply({ lists: [] }) :
            Response.json({ error, info: 'internal detail' }, { status: 400 }),
          documentState: createDesignerDocument(), canvasSize: { width: 600, height: 400 }, onClose() { closed++ },
        }))
        try {
          const alert = await view.findByRole('alert')
          assert.doesNotMatch(alert.textContent ?? '', /internal detail/)
          assert.equal(view.queryByRole('link', { name: 'Download PDF' }), null)
          if (error === message || textErrors.includes(error)) {
            assert.ok(view.getByText(error))
            assert.equal(view.queryByRole('button', { name: 'Retry' }), null)
            fireEvent.click(view.getByRole('button', { name: 'Return to design' }))
            assert.equal(closed, 1)
          } else assert.ok(view.getByRole('button', { name: 'Retry' }))
        } finally {
          view.unmount()
          await delay(0)
        }
      }
    } finally {
      fetchMock.mock.restore()
      supabase.mock.restore()
    }
  })

  it('sends the exact saved selection and withdraws a changed linked sample on return', async () => {
    const { render, fireEvent, waitFor } = testing
    const draftId = randomUUID(), draftRevision = new Date().toISOString(), senderId = randomUUID()
    const selected = senderSelection(randomUUID(), senderId)
    const id = randomUUID(), url = '/api/design/preview?id=' + id
    const uploads: unknown[] = []
    let reads = 0
    const supabase = mock.method(client, 'createClient', () => ({
      auth: { getSession: async () => ({ data: { session: null } }) },
    }))
    const renderMock = mock.method(renderer, 'renderProof', async () => {})
    const fetchMock = mock.method(globalThis, 'fetch', async () => {
      throw Error('Unexpected request in preview')
    })
    const request = async (path: string, options?: RequestInit) => {
      if (path === url) {
        if (++reads === 1) return new Response('sample document', { headers: { 'Content-Type': 'application/pdf' } })
        return new Response(null, { status: 404 })
      }
      assert.equal(path, '/api/design/preview')
      uploads.push(JSON.parse(String(options?.body)))
      return Response.json({ previewId: id, pdfUrl: url, widthIn: 7, heightIn: 5, dpi: 300 })
    }
    Object.defineProperty(document, 'hidden', { configurable: true, value: false })
    const view = render(createElement(previewModule.PreviewModal, {
      request, documentState: createDesignerDocument(), canvasSize: { width: 600, height: 400 }, onClose() {},
      draftId, draftRevision, orderState: { orderId: draftId, contactCard: selected } as OrderState,
    }))
    try {
      await view.findByRole('link', { name: 'Download PDF' })
      assert.equal(uploads.length, 1)
      assert.deepEqual((uploads[0] as { draft: unknown }).draft, { draftId, revision: draftRevision, senderId })
      assert.doesNotMatch(JSON.stringify(uploads), /EXAMPLE WAY|fictional@example|202-555|UNIT 5/)
      fireEvent.focus(window)
      await waitFor(() => assert.ok(view.getByText(/Check the saved sender/)))
      assert.equal(view.queryByRole('link', { name: 'Download PDF' }), null)
      assert.equal(view.queryByRole('img', { name: 'Front of design proof' }), null)
      assert.equal(uploads.length, 1)
      assert.equal(reads, 2)
    } finally {
      view.unmount()
      await delay(0)
      Reflect.deleteProperty(document, 'hidden')
      fetchMock.mock.restore()
      renderMock.mock.restore()
      supabase.mock.restore()
    }
  })

  it('renders both sides without a PDF plugin, retries errors and discards stale proofs', async () => {
    const listId = randomUUID()
    function row(firstName: string, token: string, lastName = '') {
      const recipient = { kind: 'records', listId, recordId: randomUUID(), fingerprint: token.repeat(64) }
      return { firstName, lastName, recipient, addressLine1: '1 Paper Ln', addressLine2: '',
        city: 'Town', state: 'MA', zipCode: '01234' }
    }
    const initial = row('First', 'a'), slowRow = row('Slow', 'c'), sampleRow = row('Sample', 'b', 'Recipient')
    const recipient = sampleRow.recipient
    let withdrawn = false
    const requests: { recipient?: typeof recipient; addCropMarks: boolean }[] = []
    const auth = { getSession: async () => ({ data: { session: null } }) }
    const supabase = mock.method(client, 'createClient', () => ({ auth }))
    let resolveSlow!: (value: Response) => void
    let slowSignal: AbortSignal | null | undefined
    const slow = new Promise<Response>(resolve => { resolveSlow = resolve })
    const rendered: string[] = []
    const renderMock = mock.method(renderer, 'renderProof', async (pdf: Blob, pages: HTMLCanvasElement[]) => {
      assert.equal(pages.length, 2)
      assert.ok(pages.every(page => page.tagName === 'CANVAS'))
      const source = await pdf.text()
      rendered.push(source)
      if (source === '/corrupt.pdf') throw new Error('Unreadable proof')
    })
    const blobs = mock.method(URL, 'createObjectURL', () => { throw Error('Download must recheck ownership') })
    const files = new Map(['/initial.pdf', '/expired.pdf', '/corrupt.pdf', '/proof.pdf', '/stale.pdf']
      .map(name => [name, randomUUID()] as const))
    const preview = (name: string) => '/api/design/preview?id=' + files.get(name)
    const metadata = (name: string) => Response.json({
      previewId: files.get(name), pdfUrl: preview(name), widthIn: 4.25, heightIn: 6.25, dpi: 300,
    })
    const fetchMock = mock.method(globalThis, 'fetch', async (path: string, options: RequestInit) => {
      if (path === endpoint) {
        assert.equal(options.method, 'POST')
        const body = JSON.parse(String(options.body))
        if (body.kind === 'lists') return reply({ lists: [{ id: listId, name: 'Example list' }] })
        assert.deepEqual(body, { kind: 'records', listId, search: '' })
        return reply({ records: [initial, sampleRow, slowRow] })
      }
      if (path.startsWith('/api/design/preview?id=')) {
        if (withdrawn) return new Response(null, { status: 404 })
        assert.equal(options.cache, 'no-store')
        assert.equal(options.mode, 'same-origin')
        assert.equal(options.redirect, 'error')
        if (path === preview('/expired.pdf')) return new Response(null, { status: 404 })
        const name = [...files.keys()].find(key => preview(key) === path)
        assert.ok(name)
        return new Response(name, { headers: { 'Content-Type': 'application/pdf' } })
      }
      assert.equal(path, '/api/design/preview')
      const request = JSON.parse(String(options.body))
      requests.push(request)
      if (request.recipient?.recordId === slowRow.recipient.recordId) {
        slowSignal = options.signal
        return slow
      }
      if (request.recipient?.recordId === initial.recipient.recordId) return metadata('/initial.pdf')
      const attempt = requests.filter(r => r.recipient?.recordId === recipient.recordId).length
      if (attempt === 1) return Response.json({ error: 'Try again' }, { status: 503 })
      if (attempt === 2) return metadata('/expired.pdf')
      if (attempt === 3) return metadata('/corrupt.pdf')
      return metadata('/proof.pdf')
    })

    try {
      const { render, fireEvent, waitFor } = testing
      const { PreviewModal } = previewModule
      const view = render(createElement(PreviewModal, {
        request: globalThis.fetch,
        documentState: createDesignerDocument(), canvasSize: { width: 400, height: 600 }, onClose: () => {},
      }))
      try {
        assert.equal(view.queryByRole('tablist'), null)
        assert.equal(view.queryByText(/3D preview/i), null)
        assert.ok(view.getByText(/Rendering print proof/))
        const sample = await view.findByText('Sample Recipient')
        const download = () => view.queryByRole('link', { name: 'Download PDF' })
        const retry = async () => fireEvent.click(await view.findByRole('button', { name: 'Retry' }))
        const front = await view.findByRole('img', { name: 'Front of design proof' })
        assert.equal(dom.window.document.querySelector('iframe'), null)
        assert.equal(requests.length, 1)
        assert.equal(front.tagName, 'CANVAS')
        const firstUrl = download()?.getAttribute('href')
        assert.equal(firstUrl, preview('/initial.pdf'))
        fireEvent.click(view.getByRole('button', { name: 'Back' }))
        assert.ok(view.getByRole('img', { name: 'Back of design proof' }))
        assert.equal(front.hasAttribute('hidden'), true)
        fireEvent.click(view.getByRole('button', { name: 'Zoom' }))
        fireEvent.click(view.getByRole('button', { name: 'Fit' }))
        assert.equal(requests.length, 1)
        fireEvent.click(view.getByText('First'))
        assert.equal(download()?.getAttribute('href'), firstUrl)
        fireEvent.click(view.getByText('Slow'))
        await waitFor(() => assert.ok(slowSignal))
        assert.equal(download(), null)
        fireEvent.click(sample)
        assert.ok(await view.findByText(/could not load the proof/))
        assert.ok(slowSignal?.aborted)
        assert.equal(download(), null)
        await retry()
        assert.ok(await view.findByText(/could not load the proof/))
        assert.equal(download(), null)
        await retry()
        assert.ok(await view.findByText(/could not display the proof/))
        assert.ok(download())
        await retry()
        await view.findByRole('img', { name: 'Front of design proof' })
        const finalUrl = download()?.getAttribute('href')
        assert.equal(finalUrl, preview('/proof.pdf'))
        assert.notEqual(firstUrl, finalUrl)
        assert.equal(download()?.getAttribute('download'), 'design-proof.pdf')
        resolveSlow(metadata('/stale.pdf'))
        await delay(0)
        assert.equal(download()?.getAttribute('href'), finalUrl)
        assert.deepEqual(rendered, ['/initial.pdf', '/corrupt.pdf', '/proof.pdf'])
        assert.deepEqual(requests.at(-1)?.recipient, recipient)
        assert.equal(requests.at(-1)?.addCropMarks, true)
        assert.equal(supabase.mock.callCount(), 0)
        assert.doesNotMatch(JSON.stringify(requests), /Paper Ln|01234|Sample Recipient/)
        withdrawn = true
        Object.defineProperty(document, 'hidden', { configurable: true, value: false })
        fireEvent.focus(window)
        await view.findByText(/Check the current recipient/)
        assert.equal(download(), null)
        assert.equal(view.queryByText('Sample Recipient'), null)
      } finally {
        Reflect.deleteProperty(document, 'hidden')
        view.unmount()
        // Radix restores focus on the next timer tick using the same DOM.
        await delay(0)
      }
      assert.equal(blobs.mock.callCount(), 0)
    } finally {
      blobs.mock.restore()
      renderMock.mock.restore()
      fetchMock.mock.restore()
      supabase.mock.restore()
    }
  })
})
