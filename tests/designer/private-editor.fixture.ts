import { strict as assert } from 'node:assert'
import { simulatedEditor } from './placement-exercise'
import { transferClient } from '@/lib/assets/artwork-client'
import { artworkLifetime } from '@/lib/assets/artwork-reference'
import { objectPath } from '@/lib/assets/artwork-store'
import { privateSource } from '@/lib/assets/design-source'
import { saveOriginal } from '@/lib/assets/private-artwork'
import { specRectsPx } from '@/components/designer/mail-spec'
import type { DesignerDocument, DesignerPage, PageBackground } from '@/types/designer'
import { alice, bob } from '../tags/examples'
import { upload } from '../media/artwork-fixture'
import { element, imageData, sample } from './image-samples'

async function run() {
  const { db, local, dom, h, act, render, fireEvent, cleanup, urls, listeners, body, wait,
    redirects, visible, changeUser, failDecoding } = await simulatedEditor()
  const { PrivateAccount } = await import('@/components/auth/private-account')
  const { EditorArtwork } = await import('@/components/designer/editor-artwork')
  const { CanvasArea } = await import('@/components/designer/canvas/canvas-area')
  const { PreflightPanel } = await import('@/components/designer/preflight/preflight-panel')
  const { ImageInspector } = await import('@/components/designer/inspector/panels/image-inspector')
  const { BackgroundPanel } = await import('@/components/designer/background-panel')

  const input = upload(await imageData(460, 380, 'jpeg', 6))
  const second = upload(await imageData(21, 27))
  const uploaded = await saveOriginal(local.session(), input.file, input.bytes)
  const extra = await saveOriginal(local.session(), second.file, second.bytes)
  const first = privateSource(uploaded.artwork)
  const other = privateSource(extra.artwork)
  const background: PageBackground = { image: { ...first, fit: 'cover', opacity: 0.8 } }
  const front = element(first.src, { ...first, name: 'Logo', x: 50, height: 50 })
  const back = element(other.src, { ...other, name: 'Badge', id: 'badge' })
  const draft = sample([front, { ...front, id: 'another', name: 'Second logo' }, { ...back, hidden: true }], [back])
  draft.backgrounds = { front: background }
  const prior = JSON.stringify(draft)
  const transfers = transferClient(db, local.clock.now)
  const screen = render(h('div'))
  const click = (name: string) => act(async () => { fireEvent.click(screen.getByRole('button', { name })) })
  const check = () => { throw Error('Display cannot modify the saved design') }
  const rects = specRectsPx('postcard_4x6', 'landscape')
  const mount = (page: DesignerPage, doc: DesignerDocument = draft, enabled = true, key = 1, selected = false) => act(async () => {
    const elements = doc.pages[page], background = doc.backgrounds?.[page]
    const chosen = elements.find(el => el.type === 'image' && !el.hidden)
    const children = h('section', {},
      h(CanvasArea, {
        elements, background, specRects: rects, selectedElement: selected ? front.id : null,
        onSelectElement: check, zoom: 100, onZoomChange: check, onUpdateElement: check,
        canvasSize: { width: 600, height: 400 }, showControls: false,
      }),
      h(PreflightPanel, { activePage: page, elements, background, specRects: rects }),
      chosen?.type === 'image' && h(ImageInspector, { element: chosen, onUpdate: check, onReplace: check }),
      background && h(BackgroundPanel, {
        page, background, savedImages: [], imageLibraryError: 'Paused', isLoadingImages: false,
        isUploadingImage: false, onUploadImage: check, onChange: check, onPickImage: check,
      }),
    )
    screen.rerender(h(PrivateAccount, {
      key, closedTitle: 'Editor closed',
      children: h(EditorArtwork, { page, elements, background, children, transfers: enabled ? transfers : undefined }),
    }))
  })
  const images = () => Array.from(document.querySelectorAll('img'))
  const hidden = () => {
    assert.equal(urls.size, 0)
    assert.equal(images().length, 0)
    assert.doesNotMatch(document.body.innerHTML, /blob:|demo-|Sample #|yls:artwork|image\/png;base64/)
  }
  const ready = async () => {
    await wait(() => images().length === 3)
    assert.equal(urls.size, 1)
    const src = screen.getByAltText('Logo').getAttribute('src')!
    for (const image of images()) {
      assert.equal(image.getAttribute('src'), src)
      assert.equal(image.draggable, false)
    }
    assert.deepEqual(Buffer.from(await urls.get(src)!.arrayBuffer()), Buffer.from(input.bytes))
    assert.match(body(), /Images are for previews only/)
    assert.match(body(), /background may look blurry/)
    assert.doesNotMatch(body(), /is too low-resolution/)
    assert.match(body(), /Cropping a private image is paused/)
    assert.doesNotMatch(body(), /Crop image|unavailable|Sample #/)
    assert.doesNotMatch(document.body.innerHTML, /yls:artwork|base64|demo-|Sample #/)
  }
  const held = async () => {
    await wait(() => body().includes('Check images again'))
    hidden()
    assert.match(body(), /unavailable/)
  }
  try {
    await mount('front', draft, false)
    assert.match(body(), /Private image previews are paused/)
    hidden()
    assert.equal(db.requests.length, 0)
    await mount('front')
    await ready()
    assert.deepEqual(db.requests, ['permit', 'read', 'verify'])
    const frame = images()[0].parentElement!.style
    assert.equal(frame.width, '625px')
    assert.equal(frame.height, '425px')
    assert.equal(frame.left, '-12.5px')
    assert.equal(frame.top, '-12.5px')
    assert.equal(images()[0].style.opacity, '0.8')
    for (const selected of [false, true]) {
      await mount('front', draft, true, 1, selected)
      const artwork = screen.getByAltText('Logo').parentElement!.parentElement!
      assert.equal(artwork.style.width, '100px')
      assert.equal(artwork.style.height, '50px')
      assert.ok(!artwork.classList.contains('border-2'))
      assert.equal(artwork.classList.contains('ring-yellow-500'), selected)
    }
    const backdropOnly = sample()
    backdropOnly.backgrounds = { front: background }
    await mount('front', backdropOnly)
    assert.equal(images().length, 1)
    assert.doesNotMatch(body(), /Start your mail piece/)
    const moved = structuredClone(draft)
    moved.pages.front.reverse()
    await mount('front', moved)
    await ready()
    assert.equal(db.requests.length, 3)
    await mount('back')
    await wait(() => images().length === 1)
    assert.equal(images()[0].alt, 'Badge')
    assert.match(body(), /too low-resolution/)
    assert.equal(urls.size, 1)
    assert.deepEqual(db.requests, ['permit', 'read', 'verify', 'permit', 'read', 'verify'])
    await visible(false)
    hidden()
    await visible(true)
    await wait(() => images().length === 1)
    assert.equal(db.requests.length, 9)

    failDecoding(true)
    await mount('front')
    await held()
    failDecoding(false)
    await click('Check images again')
    await ready()
    const previousImage = screen.getByAltText('Logo')
    await act(async () => { fireEvent.error(previousImage) })
    await held()
    await click('Check images again')
    await ready()
    await act(async () => { fireEvent.error(previousImage) })
    await ready()
    await act(async () => { fireEvent.error(images()[0]) })
    await held()
    const before = db.requests.length
    const wrong = sample([{ ...front, sourceUrl: 'https://example.invalid/not-read' }])
    await mount('front', wrong)
    assert.match(body(), /missing or conflicting reference/)
    hidden()
    assert.equal(db.requests.length, before)

    // Revoke the earlier original while the later one is still loading.
    const both = sample([front, back])
    const [firstId, lastId] = [first.assetId, other.assetId].sort()
    const row = local.directory.rows.get(firstId)!
    db.before = (step, req) => {
      if (step === 'read' && req.nextUrl.pathname.endsWith(lastId)) row.is_public = true
    }
    await mount('front', both)
    await held()
    row.is_public = false
    db.before = undefined

    const receiptPath = objectPath(alice, firstId)
    const receipt = local.store.receipts.get(receiptPath)!
    db.before = (step, req) => {
      if (step === 'read' && req.nextUrl.pathname.endsWith(lastId)) local.store.receipts.delete(receiptPath)
    }
    await click('Check images again')
    await held()
    assert.equal(local.store.receipts.has(receiptPath), false)
    local.store.receipts.set(receiptPath, receipt)
    db.before = undefined
    db.after = async (step, reply) => step === 'verify'
      ? Response.json({ ...await reply.json(), checkId: alice }, { headers: reply.headers }) : reply
    await click('Check images again')
    await held()
    db.after = undefined
    await click('Check images again')
    await wait(() => images().length === 2)
    assert.equal(urls.size, 2)

    let release!: () => void
    db.after = async (step, reply) => {
      if (step === 'read') await new Promise<void>(resolve => { release = resolve })
      return reply
    }
    await mount('front')
    await wait(() => !!release)
    db.after = undefined
    await mount('back')
    await wait(() => images().length === 1)
    await act(async () => { release() })
    assert.equal(images().length, 1)
    assert.equal(images()[0].alt, 'Badge')
    assert.equal(urls.size, 1)

    db.after = (step, reply) => {
      if (step === 'read') local.now += artworkLifetime - 400
      return reply
    }
    await mount('front')
    await ready()
    await wait(() => body().includes('preview expired'))
    hidden()
    db.after = undefined
    await click('Check images again')
    await ready()
    await changeUser(bob)
    hidden()
    assert.match(body(), /Editor closed/)
    await mount('front', draft, true, 2)
    await held()
    await changeUser(alice)
    hidden()
    await mount('front', draft, true, 3)
    await ready()
    await changeUser(null)
    hidden()
    assert.equal(JSON.stringify(draft), prior)
    assert.doesNotMatch(prior, /blob:|base64|demo-|Sample #|https?:/)
    assert.equal(local.store.creations, 2)
    assert.equal(local.store.acceptances, 2)
    assert.deepEqual(redirects, [])
    db.verify()
  } finally {
    cleanup()
    dom.window.close()
  }
  assert.equal(listeners.size, 0)
  hidden()
  console.log('Verified protected editor display')
}
run().catch(error => {
  console.error(String(error).slice(0, 400), String(error?.stack).split('\n').filter(row => row.includes('fixture.ts')).slice(0, 4))
  process.exitCode = 1
})
