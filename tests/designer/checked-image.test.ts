import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { describe, it } from 'mocha'
import { createElement as h } from 'react'
import { renderToStaticMarkup as markup } from 'react-dom/server'
import type { PageBackground } from '@/types/designer'
import { RenderElement } from '@/components/designer/canvas/render-element'
import { PageBackgroundLayer } from '@/components/designer/page-background-layer'
import { AssetPicker } from '@/components/designer/asset-picker'
import { runPreflight } from '@/components/designer/preflight/preflight-rules'
import { element, imageData, pixel } from './image-samples'

const remote = 'https://fictional.invalid/private.png'
const inputs = [{ src: undefined }, { src: null }, { src: {} }, { src: 'blob:temporary' },
  { src: remote }, { src: '//fictional.invalid/other' }, { src: 'data:image/svg+xml;base64,ZmFrZQ==' },
  { src: 'data:image/png;base64,ZmFrZQ==' }, { src: pixel, assetId: 'unverified' },
  { src: pixel, sourceUrl: remote }]
const artwork = (values: object) => element(pixel, values)
const canvas = (values: object) => markup(h(RenderElement, {
  element: artwork(values), fonts: [], editing: false, onEdit() {}, onUpdate() {},
}))
const background = (values: object) => markup(h(PageBackgroundLayer, {
  background: { image: { fit: 'cover', ...values } } as PageBackground,
}))

if (require.main === module) {
  void exercise().catch(error => { console.error(error); process.exitCode = 1 })
} else describe('Private image display', () => {
  it('does not emit a borrowed, remote, absent or unsupported source into the page', () => {
    for (const input of inputs) {
      const rendered = canvas(input) + background(input)
      assert.doesNotMatch(rendered, /<img|fictional\.invalid|base64/)
      assert.match(rendered, /Image unavailable/)
      const issues = runPreflight([artwork(input)], {})
      assert.ok(issues.some(issue => issue.rule === 'image-unavailable' && issue.severity === 'error'))
    }
    assert.match(canvas({ src: 'placeholder:Logo' }), /Logo/)
    assert.doesNotMatch(canvas({ hidden: true }), /<img/)
    assert.deepEqual(runPreflight([artwork({ src: remote, hidden: true })], {}), [])
    const picker = markup(h(AssetPicker, {
      mode: 'insert', isLoadingImages: false, isUploadingImage: false,
      imageLibraryError: 'Uploads paused',
      savedImages: [{ id: 'held', url: remote, name: 'Fictional name', sourceUrl: remote }],
      async onUploadImage() { return false }, onPick() {},
    }))
    assert.match(picker, /Uploads paused/)
    assert.doesNotMatch(picker, /<img|fictional\.invalid|Fictional name|type="file"/)
  })

  it('draws inline PNG and JPEG in both layers', async () => {
    for (const src of [pixel, await imageData(30, 10, 'jpeg')]) {
      assert.ok(canvas({ src }).includes(src))
      assert.ok(background({ src }).includes(src))
      assert.deepEqual(runPreflight([artwork({ src })], {}), [])
    }
  })

  it('withdraws stale image measurements and holds unresolved crops', function () {
    this.timeout(30000)
    const result = execFileSync(process.execPath, ['-r', './tests/setup/register.js', __filename], { encoding: 'utf8' })
    assert.match(result, /Image handling passed/)
  })
})

async function exercise() {
  const { JSDOM } = await import('jsdom')
  const dom = new JSDOM('<body></body>', { url: 'http://localhost:3010/' })
  const loaded: string[] = []
  const probes: Probe[] = []
  class Probe {
    naturalWidth = 500
    naturalHeight = 120
    onload?: () => void
    set src(value: string) { loaded.push(value); probes.push(this) }
  }
  for (const name of ['window', 'document', 'Node', 'NodeFilter', 'HTMLElement', 'HTMLInputElement',
    'MutationObserver', 'CustomEvent', 'getComputedStyle', 'Element', 'Event'] as const) {
    Object.defineProperty(globalThis, name, { configurable: true, value: dom.window[name] })
  }
  Object.assign(globalThis, { Image: Probe, ResizeObserver: class { observe() {} unobserve() {} disconnect() {} } })
  const { act, renderHook, render, fireEvent } = await import('@testing-library/react/pure')
  const { useImageNaturalSizes } = await import('@/components/designer/preflight/use-image-natural-sizes')
  const hidden = artwork({ id: 'hidden', hidden: true })
  const blocked = inputs.map((value, index) => artwork({ ...value, id: String(index) }))
  const view = renderHook(useImageNaturalSizes, { initialProps: [hidden, ...blocked, element()] })
  assert.deepEqual(loaded, [pixel])
  act(() => probes[0].onload?.())
  assert.deepEqual(view.result.current['image-1'], { w: 500, h: 120 })
  view.rerender([element(pixel, { assetId: 'unverified' })])
  assert.deepEqual(view.result.current, {})
  view.rerender([element()])
  const late = probes[1].onload
  view.rerender([element(pixel, { hidden: true })])
  act(() => late?.())
  assert.deepEqual(view.result.current, {})
  assert.deepEqual(loaded, [pixel, pixel])
  view.unmount()

  // Node does not load the crop component's external stylesheet.
  require.extensions['.css'] = () => {}
  const { ImageInspector } = await import('@/components/designer/inspector/panels/image-inspector')
  for (const input of inputs) {
    const inspector = render(h(ImageInspector, { element: artwork(input), onUpdate() {}, onReplace() {} }))
    assert.doesNotMatch(inspector.container.innerHTML, /fictional\.invalid|base64|Crop image/)
    assert.ok(inspector.getByRole('button', { name: 'Replace image' }))
    inspector.unmount()
  }
  const changes: object[] = []
  const inspector = render(h(ImageInspector, {
    element: artwork({ sourceUrl: pixel }), onUpdate: change => changes.push(change), onReplace() {},
  }))
  fireEvent.click(inspector.getByRole('button', { name: 'Crop image' }))
  const apply = inspector.getByRole('button', { name: 'Apply crop' })
  fireEvent.click(apply)
  assert.equal(changes.length, 0)
  assert.ok(inspector.getByRole('alert'))
  const image = dom.window.document.querySelector('img')
  assert.ok(image)
  for (const [name, value] of Object.entries({ width: 100, height: 50, naturalWidth: 100, naturalHeight: 50, complete: true })) {
    Object.defineProperty(image, name, { configurable: true, value })
  }
  const canvas = dom.window.HTMLCanvasElement.prototype
  let drawn: number[] = []
  Object.defineProperty(canvas, 'getContext', { value: () => ({
    drawImage(_image: unknown, ...args: number[]) { drawn = args },
  }) })
  let crop = remote
  canvas.toDataURL = () => crop
  fireEvent.click(apply)
  assert.deepEqual(changes, [])
  crop = await imageData(80, 40)
  fireEvent.click(apply)
  assert.deepEqual(drawn, [10, 5, 80, 40, 0, 0, 80, 40])
  assert.deepEqual(changes, [{ src: crop, assetId: undefined, sourceUrl: undefined }])
  inspector.unmount()
  await new Promise(resolve => setTimeout(resolve, 5))
  dom.window.close()
  console.log('Image handling passed')
}
