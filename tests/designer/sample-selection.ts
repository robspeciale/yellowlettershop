import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { mock } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { createElement } from 'react'
import * as renderer from '../../components/designer/preview/pdf-render'
import { createDesignerDocument } from '../../components/designer/designer-templates'
import type { OrderState } from '@/types/orders'

export async function sampleSelection(
  { render, fireEvent, waitFor }: typeof import('@testing-library/react/pure'),
  { PreviewModal }: typeof import('../../components/designer/preview-modal'),
) {
  const first = randomUUID(), second = randomUUID()
  const draftId = randomUUID()
  const revision = new Date().toISOString()
  const documentState = createDesignerDocument()
  const image = mock.method(renderer, 'renderProof', async () => {})
  const history: string[] = []
  const sent: string[] = []
  const requests: AbortSignal[] = []
  const proof = randomUUID(), pdfUrl = '/api/design/preview?id=' + proof
  const path = '/api/designer/recipients'
  const reply = (data: object) => Response.json(data, { headers:{ 'X-YLS-Viewer':'matched' } })
  let finish!: (value:Response) => void
  const paused = new Promise<Response>(resolve => { finish = resolve })
  const selected = (jobId: string) => ({
    firstName:jobId === first ? 'First' : 'Second', lastName:'Example',
    addressLine1:'10 Fictional Road', addressLine2:'', city:'Town', state:'MA', zipCode:'01234',
    recipient:{ kind:'order', jobId, draftId, revision, index:0, fingerprint:(jobId === first ? 'a' : 'b').repeat(64) },
  })
  const request = async (url: string, options?: RequestInit) => {
    history.push(url)
    if (url === pdfUrl) return new Response('sample document', { headers:{ 'Content-Type':'application/pdf' } })
    assert.equal(options?.method, 'POST')
    const query = JSON.parse(String(options.body))
    if (url === '/api/design/preview') {
      sent.push(String(options.body))
      assert.deepEqual(query.recipient, selected(second).recipient)
      return reply({ previewId:proof, pdfUrl, widthIn:7, heightIn:5, dpi:300 })
    }
    assert.equal(url, path)
    assert.equal(query.kind, 'order')
    assert.equal(query.draftId, draftId)
    assert.equal(query.revision, revision)
    if (query.jobId === first) {
      requests.push(options.signal!)
      return paused
    }
    assert.equal(query.jobId, second)
    const records = [selected(second)]
    if (query.search === 'wrong') return reply({ records:[selected(first)] })
    if (query.search === 'unmatched') return Response.json({ records })
    if (query.search === 'duplicate') return reply({ records:records.concat(records) })
    if (query.search === 'private query') {
      requests.push(options.signal!)
      return new Promise<Response>(resolve => { finish = resolve })
    }
    return reply({ records })
  }
  const screen = (orderId: string) => createElement(PreviewModal, {
    request, documentState, draftId, draftRevision:revision, onClose() {}, canvasSize:{width:400,height:600},
    orderState:{ orderId:draftId, addressValidation:{orderId} } as OrderState,
  })
  const view = render(screen(first))
  try {
    const download = () => view.queryByRole('link', { name:'Download PDF' })
    const search = (value:string) => fireEvent.change(view.getByLabelText('Search recipients'), { target:{value} })
    await waitFor(() => assert.equal(requests.length, 1))
    view.rerender(screen(second))
    assert.ok(requests[0].aborted)
    await view.findByText('Second Example')
    await waitFor(() => assert.ok(download()))
    assert.equal(view.queryByLabelText('Mailing list'), null)
    finish(reply({ records:[selected(first)] }))
    await delay(0)
    assert.equal(view.queryByText('First Example'), null)
    assert.equal(sent.length, 1)
    assert.doesNotMatch(sent[0], /Fictional Road|01234|Second Example/)
    search('private query')
    await waitFor(() => assert.equal(requests.length, 2))
    assert.equal(download(), null)
    assert.equal(view.queryByText('Second Example'), null)
    const stale = finish
    for (const term of ['wrong', 'unmatched', 'duplicate']) {
      search(term)
      await view.findByText(/Check the current recipient/)
      assert.equal(download(), null)
      assert.equal(view.queryByText('First Example'), null)
      assert.equal(view.queryByText('Second Example'), null)
      fireEvent.click(view.getByRole('button', { name:'Retry' }))
      await view.findByText(/Select a recipient to make/)
      assert.equal(download(), null)
      fireEvent.click(view.getByText('Second Example'))
      await waitFor(() => assert.ok(download()))
    }
    assert.ok(requests[1].aborted)
    stale(reply({records:[selected(first)]}))
    await delay(0)
    assert.equal(view.queryByText('First Example'), null)
    assert.equal(view.getByText('Second Example').closest('button')?.getAttribute('aria-pressed'), 'true')
    assert.ok(history.every(url => [path, pdfUrl, '/api/design/preview'].includes(url)))
    assert.equal(sent.length, 4)
  } finally {
    view.unmount()
    image.mock.restore()
    await delay(0)
  }
}

export async function heldListSelection(
  { render, fireEvent, waitFor }: typeof import('@testing-library/react/pure'),
  { PreviewModal }: typeof import('../../components/designer/preview-modal'),
) {
  const first = randomUUID(), second = randomUUID(), previewId = randomUUID()
  const pdfUrl = '/api/design/preview?id=' + previewId
  const image = mock.method(renderer, 'renderProof', async () => {})
  const reply = (body:object) => Response.json(body, {headers:{'X-YLS-Viewer':'matched'}})
  const printed: string[] = [], reads: string[] = []
  let holdSecond = false, holdProof = false
  const request = async (url: string, options?: RequestInit) => {
    if (url === pdfUrl) return new Response('sample', {headers:{'Content-Type':'application/pdf'}})
    const input = JSON.parse(String(options?.body))
    if (url === '/api/design/preview') {
      printed.push(input.recipient.listId)
      return holdProof ? new Response(null, {status:409}) : reply({ pdfUrl, previewId, widthIn:7, heightIn:5, dpi:300 })
    }
    assert.equal(url, '/api/designer/recipients')
    if (input.kind === 'lists') return reply({ lists:[{id:first,name:'Review'},{id:second,name:'Available'}] })
    reads.push(input.listId)
    if (input.listId === first || holdSecond) return new Response(null, {status:holdSecond ? 503 : 409})
    const row = (name:string, hash:string) => ({
      firstName:name, lastName:'Example', addressLine1:'10 Fictional Road', addressLine2:'',
      city:'Town', state:'MA', zipCode:'01234',
      recipient:{kind:'records', listId:second, recordId:randomUUID(), fingerprint:hash.repeat(64)},
    })
    return reply({records:[row('Different','d'),row('Chosen','e')]})
  }
  const view = render(createElement(PreviewModal, {
    request, documentState:createDesignerDocument(), onClose() {}, canvasSize:{width:400,height:600},
  }))
  const download = () => view.queryByRole('link', {name:'Download PDF'})
  const source = () => view.getByLabelText('Mailing list') as HTMLSelectElement
  const retry = () => fireEvent.click(view.getByRole('button', {name:'Retry'}))
  const held = async (id:string) => {
    await view.findByText(/Check the current recipient/)
    assert.equal(source().value, id)
    assert.equal(download(), null)
    assert.equal(view.queryByText('Chosen Example'), null)
  }
  try {
    await held(first)
    fireEvent.change(source(), {target:{value:second}})
    await view.findByText(/Select a recipient to make/)
    assert.equal(printed.length, 0)
    holdProof = true
    fireEvent.click(view.getByText('Chosen Example'))
    await held(second)
    holdProof = false
    holdSecond = true
    retry()
    await held(second)
    holdSecond = false
    retry()
    await view.findByText(/Select a recipient to make/)
    assert.equal(download(), null)
    assert.equal(view.getByText('Different Example').closest('button')?.getAttribute('aria-pressed'), 'false')
    assert.deepEqual(printed, [second])
    fireEvent.click(view.getByText('Chosen Example'))
    await waitFor(() => assert.ok(download()))
    assert.deepEqual(reads, [first, second, second, second])
    assert.deepEqual(printed, [second,second])
  } finally {
    view.unmount()
    image.mock.restore()
    await delay(0)
  }
}
