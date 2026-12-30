import { strict as assert } from 'node:assert'
import sharp from 'sharp'
import type { QrDesignElement } from '@/types/designer'
import { simulatedEditor } from './placement-exercise'
import { readSample } from './qr-sample-reader'
import { sample } from './image-samples'

async function run() {
  const { h, render, fireEvent, cleanup, dom, act, db } = await simulatedEditor()
  const { useDesignerHistory } = await import('@/hooks/use-designer-history')
  const { RenderElement } = await import('@/components/designer/canvas/render-element')
  const { QrInspector } = await import('@/components/designer/inspector/panels/qr-inspector')
  const first: QrDesignElement = {
    id: 'qr', name: 'Example code', type: 'qr', x: 75, y: 100, width: 180, height: 90,
    zIndex: 1, foreground: '#123', background: '#fff', value: 'proof-alpha',
  }
  let history!: ReturnType<typeof useDesignerHistory>
  let changed = 0
  function Demo() {
    history = useDesignerHistory(() => { changed++ })
    const doc = history.documentState
    const item = doc.pages.front[0]
    if (item?.type !== 'qr') return null
    const update = (patch: Partial<QrDesignElement>) =>
      history.commitDocument({ ...doc, pages: { ...doc.pages, front: [{ ...item, ...patch }] } })
    return h('div', null,
      h(RenderElement, {
        element: item, fonts: [], editing: false, onEdit: () => {},
        onUpdate: patch => update(patch as Partial<QrDesignElement>),
      }),
      h(QrInspector, { element: item, onUpdate: update }),
    )
  }
  try {
    const view = render(h(Demo))
    const load = async (value: QrDesignElement) => { await act(async () => history.hydrate(sample([value]))) }
    const field = () => view.getByRole('textbox', { name: 'QR value' }) as HTMLTextAreaElement
    const set = async (value: string) => {
      await act(async () => { fireEvent.change(field(), { target: { value } }) })
    }
    const symbol = () => view.getByRole('img', { name: 'Example code' })
    const read = async () => {
      const node = symbol().cloneNode(true) as SVGElement
      assert.equal(node.getAttribute('preserveAspectRatio'), 'xMidYMid meet')
      assert.equal(node.getAttribute('viewBox'), '0 0 29 29')
      node.setAttribute('width', '580')
      node.setAttribute('height', '290')
      node.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
      const pixels = await sharp(Buffer.from(node.outerHTML)).flatten({ background: '#ffffff' }).greyscale().raw().toBuffer()
      return readSample(21, (row, col) => pixels[(row * 10 + 45) * 580 + col * 10 + 190] < 125)
    }
    await load(first)
    assert.equal(await read(), 'proof-alpha')
    field().focus()
    await set('proof-beta')
    assert.equal(document.activeElement, field())
    assert.equal(await read(), 'proof-beta')
    for (const value of ['', ' ', '{bad}', '{{first_name}}', 'x'.repeat(3200)]) {
      await set(value)
      assert.equal(view.container.querySelector('svg[role="img"]'), null)
      assert.equal(view.container.querySelector('img'), null)
      assert.equal(view.getByRole('img').getAttribute('aria-label'), view.getByRole('status').textContent)
      assert.equal(field().value, value)
    }
    await set('proof-gamma')
    const reopened = JSON.parse(JSON.stringify(history.documentState))
    await load({ ...first, foreground: '#fff' })
    assert.equal(view.container.querySelector('svg[role="img"]'), null)
    await act(async () => history.hydrate(reopened))
    assert.equal(await read(), 'proof-gamma')
    for (const ending of ['\n', '\r\n', '\r']) {
      await load({ ...first, value: 'one' + ending + 'two' })
      assert.equal(field().value, 'one\ntwo')
      await set(field().value + '!')
      const saved = JSON.parse(JSON.stringify(history.documentState))
      await act(async () => history.hydrate(saved))
      assert.equal(await read(), 'one' + ending + 'two!')
      assert.equal(field().value, 'one\ntwo!')
    }
    await load({ ...first, locked: true })
    assert.ok(field().matches(':disabled'))
    const count = changed
    await set('wrong')
    assert.equal(changed, count)
    assert.equal(await read(), 'proof-alpha')
    assert.deepEqual(db.requests, [])
    view.unmount()
    assert.equal(view.container.childElementCount, 0)
    console.log('Verified QR editing and recovery')
  } finally {
    cleanup()
    dom.window.close()
  }
}
run().catch(error => { console.error(error); process.exitCode = 1 })
